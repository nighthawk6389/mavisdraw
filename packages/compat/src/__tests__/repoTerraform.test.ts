import { describe, it, expect } from 'vitest';
import { analyzeRepo, isManifest, type RepoModel } from '../repo';
import { HclError, parseHcl } from '../repo/hcl';
import { terraformWorkloads } from '../repo/terraform';

const analyze = (files: Record<string, string>): RepoModel =>
  analyzeRepo({ name: 'infra', files: Object.keys(files), read: (p) => files[p] });
const linksOf = (m: RepoModel, name: string) =>
  m.components
    .find((c) => c.name === name)
    ?.links?.map((l) => `${l.how} ${l.to}`)
    .sort();

describe('reading HCL', () => {
  it('attributes, blocks, comments, heredocs and every kind of expression', () => {
    const body = parseHcl(`
# a comment
resource "aws_x" "y" { # another
  name  = "a-\${var.b}-$\${not} \\"q\\"" // and another
  count = var.on && !var.off ? 1 + 2 * 3 : 0
  list  = [1, "two", /* three */ aws_z.a[0].b, aws_z.all[*].id,]
  map   = {
    a   = 1
    "b" : f(1,
      2)
    (var.k) = "v"
  }
  each = { for k, v in var.m : k => v.name if v.on }
  text = <<-EOF
    {"x": "\${var.y}"}
    EOF
  nested "l" {
    x = -1
  }
}
locals { one = 1 }`);
    const [resource, locals] = body.blocks;
    expect(resource.labels).toEqual(['aws_x', 'y']);
    expect(Array.from(resource.body.attributes.keys())).toEqual([
      'name',
      'count',
      'list',
      'map',
      'each',
      'text',
    ]);
    expect(resource.body.attributes.get('name')).toMatchObject({
      is: 'template',
      parts: [{ value: 'a-' }, { is: 'get' }, { value: '-$${not} "q"' }],
    });
    expect(resource.body.blocks[0]).toMatchObject({ type: 'nested', labels: ['l'] });
    expect(locals.body.attributes.has('one')).toBe(true);
  });

  it('refuses what isn’t HCL, quickly', () => {
    const n = 200_000;
    for (const bad of [
      'a = ',
      'a = "x',
      'a {',
      '}',
      'a = <<EOF\nnever',
      '('.repeat(n),
      `a = ${'('.repeat(n)}`,
      `a = ${'!'.repeat(n)}`,
      `a = "${'${"'.repeat(n / 3)}`,
      'a {'.repeat(n / 3),
      `a = ${'1 ? 2 : '.repeat(n / 8)}`,
      `a = x${'['.repeat(n)}`,
    ]) {
      const from = performance.now();
      expect(() => parseHcl(bad), bad.slice(0, 20)).toThrow(HclError);
      expect(performance.now() - from).toBeLessThan(1000);
    }
  });
});

const SERVERLESS: Record<string, string> = {
  'services/orders/package.json': JSON.stringify({ name: '@shop/orders' }),
  'services/billing/package.json': JSON.stringify({ name: '@shop/billing' }),
  'infra/variables.tf': `
variable "environment" { default = "dev" }
variable "db_password" { default = "hunter2" }
locals { prefix = "shop-\${var.environment}" }`,
  'infra/queues.tf': `
resource "aws_sqs_queue" "orders" {
  name = "\${local.prefix}-order-events"
  redrive_policy = jsonencode({ deadLetterTargetArn = aws_sqs_queue.dead.arn })
}
resource "aws_sqs_queue" "dead" { name = "\${local.prefix}-order-events-dlq" }
resource "aws_sns_topic" "placed" { name = "\${local.prefix}-order-placed" }
resource "aws_sns_topic_subscription" "to_queue" {
  topic_arn = aws_sns_topic.placed.arn
  protocol  = "sqs"
  endpoint  = aws_sqs_queue.orders.arn
}
resource "aws_db_instance" "main" {
  engine   = "postgres"
  db_name  = "orders"
  password = var.db_password
}`,
  'infra/functions.tf': `
data "archive_file" "billing" {
  type       = "zip"
  source_dir = "\${path.module}/../services/billing/dist"
}
resource "aws_lambda_function" "orders" {
  function_name = "\${local.prefix}-orders"
  image_uri     = "\${aws_ecr_repository.orders.repository_url}:latest"
  environment {
    variables = {
      ORDER_PLACED_PUBLISH_TOPIC_ARN = aws_sns_topic.placed.arn
      DATABASE_URL = "postgres://app:\${var.db_password}@\${aws_db_instance.main.address}:5432/orders"
      BILLING = aws_lambda_function.invoices.function_name
    }
  }
}
resource "aws_lambda_function" "invoices" {
  function_name = "\${local.prefix}-invoices"
  filename      = data.archive_file.billing.output_path
  environment {
    variables = merge({ LOG = "info" }, { REDIS_HOST = aws_elasticache_cluster.cache.cache_nodes[0].address })
  }
}
resource "aws_elasticache_cluster" "cache" { engine = "redis" }
resource "aws_lambda_event_source_mapping" "x" {
  event_source_arn = aws_sqs_queue.orders.arn
  function_name    = aws_lambda_function.invoices.arn
}
resource "aws_ecr_repository" "orders" { name = "orders" }`,
};

describe('Terraform on the map', () => {
  it('joins functions to the queues, topics and databases they’re given', () => {
    const model = analyze(SERVERLESS);
    expect(model.components.map((c) => c.id).sort()).toEqual([
      'services/billing',
      'services/orders',
    ]);
    expect(linksOf(model, 'orders')).toEqual([
      'calls services/billing',
      'publishes sns/order-placed',
      'reads-writes postgres/orders',
    ]);
    // By way of the queue it reads, the topic too
    expect(linksOf(model, 'billing')).toEqual([
      'caches redis',
      'consumes sns/order-placed',
      'consumes sqs/order-events',
    ]);
    // The dead-letter queue isn't one anything uses, and the password goes nowhere
    expect(JSON.stringify(model)).not.toMatch(/dlq|hunter2/);
  });

  it('follows local modules, their outputs and for_each', () => {
    const model = analyze({
      'terraform/envs/prod/main.tf': `
module "orders" {
  source    = "../../modules/service"
  name      = "orders"
  image     = "acme/orders:1"
  env_vars  = { ORDERS_QUEUE_PRODUCER_URL = module.queues["orders"].url, PAYMENTS_URL = module.payments.url }
}
module "payments" {
  source   = "../../modules/service"
  name     = "payments"
  image    = "acme/payments"
  env_vars = { INPUT_QUEUE_URL = module.queues["orders"].url }
}
module "queues" {
  source   = "../../modules/queue"
  for_each = toset(["orders", "refunds"])
  name     = each.key
}`,
      'terraform/envs/dev/main.tf': `
module "only_dev" {
  source = "../../modules/service"
  name = "playground"
  image = "x/y"
  env_vars = {}
}`,
      'terraform/modules/service/main.tf': `
variable "name" {}
variable "image" {}
variable "env_vars" { type = map(string) }
resource "google_cloud_run_v2_service" "this" {
  name = var.name
  template {
    containers {
      image = var.image
      dynamic "env" {
        for_each = var.env_vars
        content {
          name  = env.key
          value = env.value
        }
      }
    }
  }
}
output "url" { value = google_cloud_run_v2_service.this.uri }`,
      'terraform/modules/queue/main.tf': `
variable "name" {}
resource "aws_sqs_queue" "this" { name = "\${var.name}-queue" }
output "url" { value = aws_sqs_queue.this.url }`,
    });
    expect(model.components.map((c) => c.name).sort()).toEqual(['orders', 'payments']);
    expect(linksOf(model, 'orders')).toEqual([
      expect.stringMatching(/^calls .*#payments$/),
      'publishes sqs/orders-queue',
    ]);
    expect(linksOf(model, 'payments')).toEqual(['consumes sqs/orders-queue']);
  });

  it('containers on ECS, Kubernetes, Google Cloud and Azure', () => {
    const model = analyze({
      'main.tf': `
resource "aws_ecs_task_definition" "api" {
  family = "api"
  container_definitions = jsonencode([
    { name = "datadog-agent", image = "datadog/agent", environment = [{ name = "NATS_URL", value = "nats://x" }] },
    { name = "api", image = "acme/api", environment = [
      { name = "TABLE", value = aws_dynamodb_table.carts.name },
      { name = "EVENTS_OUT_STREAM", value = aws_kinesis_stream.events.name },
    ] },
  ])
}
resource "aws_ecs_task_definition" "worker" {
  family = "worker"
  container_definitions = <<EOF
[{"name": "worker", "image": "acme/worker", "environment": [
  {"name": "QUEUE_TO_WORK_ON", "value": "\${aws_sqs_queue.jobs.id}"},
  {"name": "API", "value": "http://\${aws_ecs_task_definition.api.family}:80"}]}]
EOF
}
resource "aws_sqs_queue" "jobs" { name_prefix = "x" }
resource "aws_dynamodb_table" "carts" { name = "carts" }
resource "aws_kinesis_stream" "events" { name = "events" }
resource "kubernetes_deployment" "web" {
  metadata { name = "web" }
  spec { 
    template { 
      spec { 
        container {
          image = "acme/web"
          env { 
            name = "KAFKA_BROKERS" 
            value = aws_msk_cluster.k.bootstrap_brokers 
          }
          env {
            name = "CLICKS_PRODUCER_TOPIC"
            value = kafka_topic.clicks.name
          }
        }
      }
    }
  }
}
resource "aws_msk_cluster" "k" {}
resource "kafka_topic" "clicks" { name = "clicks" }
resource "google_cloudfunctions2_function" "mail" {
  name = "mail"
  service_config { environment_variables = { DB = google_sql_database_instance.pg.connection_name } }
  event_trigger { pubsub_topic = google_pubsub_topic.signups.id }
}
resource "google_pubsub_topic" "signups" { name = "signups" }
resource "google_sql_database_instance" "pg" { database_version = "POSTGRES_15" }
resource "google_sql_database" "users" { 
  name = "users" 
  instance = google_sql_database_instance.pg.name
}
resource "azurerm_linux_web_app" "shop" {
  name = "shop"
  app_settings = { "INVOICE_IN" = azurerm_servicebus_queue.invoices.name }
}
resource "azurerm_servicebus_queue" "invoices" { name = "invoices" }`,
    });
    expect(linksOf(model, 'api')).toEqual(['publishes kinesis/events', 'reads-writes dynamodb']);
    expect(linksOf(model, 'worker')).toEqual(['calls main.tf#api', 'uses sqs/jobs']);
    expect(linksOf(model, 'web')).toEqual(['publishes kafka/clicks']);
    expect(linksOf(model, 'mail')).toEqual([
      'consumes pubsub/signups',
      'reads-writes postgres/users',
    ]);
    expect(linksOf(model, 'shop')).toEqual(['consumes servicebus/invoices']);
  });

  it('knows registry modules by what they make, and a company’s own by what they’re given', () => {
    const model = analyze({
      'main.tf': `
variable "env" { default = "dev" }
module "jobs" {
  source = "terraform-aws-modules/sqs/aws"
  name   = "jobs-\${var.env}"
}
module "worker" {
  source  = "git::https://github.com/acme/tf-service.git?ref=v2"
  image   = "acme/job-runner"
  environment = { JOBS_CONSUMER_QUEUE = module.jobs.queue_url }
}
module "network" {
  source = "acme/network/aws"
  cidr   = "10.0.0.0/8"
}
resource "aws_sqs_queue" "prod_only" {
  count = var.env == "prod" ? 1 : 0
  name  = "audit"
}
resource "aws_sqs_queue" "off" {
  count = 0
  name  = "off"
}
module "auditor" {
  source = "acme/service/aws"
  image  = "acme/auditor"
  environment = { AUDIT_IN_QUEUE = aws_sqs_queue.prod_only[0].url, OFF = aws_sqs_queue.off[0].url }
}`,
    });
    expect(model.components.map((c) => c.name).sort()).toEqual(['auditor', 'worker']);
    expect(linksOf(model, 'worker')).toEqual(['consumes sqs/jobs']);
    expect(linksOf(model, 'auditor')).toEqual(['consumes sqs/audit']);
  });

  it('reads .tf files, never variables’ values or state', () => {
    expect(isManifest('infra/main.tf')).toBe(true);
    for (const f of [
      'infra/terraform.tfvars',
      'infra/prod.auto.tfvars',
      'infra/terraform.tfstate',
      'infra/.terraform/modules/x/main.tf',
    ])
      expect(isManifest(f), f).toBe(false);
  });

  it('isn’t held up by configurations made to never end', () => {
    const doubling = Array.from({ length: 80 }, (_, i) => `l${i + 1} = [local.l${i}, local.l${i}]`);
    const texts = Array.from(
      { length: 80 },
      (_, i) => `t${i + 1} = "\${local.t${i}}\${local.t${i}}"`,
    );
    const refs = Array.from(
      { length: 80 },
      (_, i) => `r${i + 1} = "\${local.r${i}}\${local.r${i}}"`,
    );
    const files: Record<string, string> = {
      ...SERVERLESS,
      'x/main.tf': `
locals {
  l0 = 1
  t0 = "a"
  r0 = aws_sqs_queue.q.arn
  loop = local.loop
  ${[...doubling, ...texts, ...refs].join('\n  ')}
}
resource "aws_sqs_queue" "q" { name = aws_sqs_queue.p.name }
resource "aws_sqs_queue" "p" { name = "\${aws_sqs_queue.q.name}\${aws_sqs_queue.q.name}" }
resource "aws_lambda_function" "f" {
  function_name = "f"
  environment { variables = { A = local.l80, B = local.t80, C = local.r80, D = local.loop, E = aws_sqs_queue.p.url } }
}
module "a" { source = "../y" }`,
      'y/main.tf': `
module "b" { 
  source = "../y"
  count = 50
}
`,
    };
    // Modules inside modules, 50 of each: 50⁵ of the last
    for (let i = 0; i < 5; i++)
      files[`many/${i}/main.tf`] = `
module "next" {
  source = "../${i + 1}"
  count  = 50
}
resource "aws_sqs_queue" "q" { name = "q" }`;
    files['many/5/main.tf'] = 'resource "aws_sqs_queue" "q" { name = "q" }';
    const from = performance.now();
    const model = analyze(files);
    const own = terraformWorkloads(['x/main.tf', 'y/main.tf'], (f) => files[f]);
    expect(own.workloads.length + own.technologies.length).toBeGreaterThan(0);
    expect(performance.now() - from).toBeLessThan(4000);
    expect(linksOf(model, 'orders')).toContain('publishes sns/order-placed');
  });

  describe('each on its own finishes, with the rest of the map intact', () => {
    const chain = (n: number, line: (i: number) => string) =>
      Array.from({ length: n }, (_, i) => line(i)).join('\n');
    const lambda = (settings: string) => `
resource "aws_lambda_function" "f" {
  function_name = "f"
  environment {
    variables = {
      ${settings}
    }
  }
}`;
    const hostile: Record<string, string> = {
      'a long chain of locals': `locals {
c0 = "x"
${chain(8000, (i) => `c${i + 1} = local.c${i}`)}
}${lambda('A = local.c8000')}`,
      'a long sum': lambda(`A = 1${' + 1'.repeat(50_000)}`),
      'a long path': lambda(`A = x${'.y'.repeat(50_000)}`),
      'queues named after each other': chain(
        2000,
        (i) => `resource "aws_sqs_queue" "n${i}" {\nname = aws_sqs_queue.n${i + 1}.name\n}`,
      ),
      'databases on each other': chain(
        2000,
        (i) =>
          `resource "google_sql_database" "d${i}" {\ninstance = google_sql_database.d${i + 1}.name\n}`,
      ),
      'text that grows by being replaced': `locals {
  big = "${'a'.repeat(3900)}"
}${lambda(chain(400, (i) => `V${i} = [for a in split("", local.big) : replace(local.big, "a", local.big)]`))}`,
      'text that grows by being joined': `locals {
  big = "${'a'.repeat(3900)}"
  many = [for a in split("", local.big) : local.big]
}${lambda(chain(400, (i) => `V${i} = [for a in local.many : join(local.big, local.many)]`))}`,
    };
    for (const [name, text] of Object.entries(hostile))
      it(name, () => {
        const files: Record<string, string> = { ...SERVERLESS, 'zz/main.tf': text };
        const from = performance.now();
        const model = analyze(files);
        expect(performance.now() - from).toBeLessThan(4000);
        expect(linksOf(model, 'orders')).toContain('publishes sns/order-placed');
      });
  });
});
