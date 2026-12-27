import { describe, it, expect } from 'vitest';
import { analyzeRepo, describeDrift, describeUnread, diffModels, stitchRepos } from '../repo';
import { shortened } from '../repo/unread';

const PLATFORM: Record<string, string> = {
  'services/orders/package.json': JSON.stringify({
    name: 'orders',
    dependencies: { stripe: '1', lib: '1' },
  }),
  'services/billing/package.json': JSON.stringify({ name: 'billing' }),
  'packages/lib/package.json': JSON.stringify({ name: 'lib' }),
  'docker-compose.yml': `
services:
  orders:
    build: services/orders
    environment:
      BILLING_URL: http://billing:80
      DB: postgres://pg/orders
  billing:
    build: services/billing`,
  'k8s/orders/app.yaml': `
kind: Deployment
metadata: { name: orders }
spec: { template: { spec: { containers: [{ image: acme/orders, env: [{ name: CACHE, value: "store:6379" }] }] } } }`,
  'k8s/store/store.yaml': `
kind: Deployment
metadata: { name: store }
spec: { template: { spec: { containers: [{ image: "redis:7" }] } } }`,
  'k8s/mailer/mailer.yaml': `
kind: Deployment
metadata: { name: mailer }
spec: { template: { spec: { containers: [{ image: acme/mailer }] } } }`,
  'infra/main.tf': `
resource "aws_lambda_function" "billing" {
  function_name = "billing"
  environment { variables = { JOBS_IN = module.jobs.url } }
}
module "jobs" { source = "../modules/jobs" }`,
  'modules/jobs/main.tf': `
resource "aws_sqs_queue" "jobs" { name = "jobs" }
output "url" { value = aws_sqs_queue.jobs.url }`,
};
/** `unread`: files that are there, but too big or too many to read. `gone`: deleted. */
const at = (
  change: { unread?: string[]; gone?: string[]; files?: Record<string, string> } = {},
) => {
  const all = { ...PLATFORM, ...change.files };
  for (const f of change.gone ?? []) delete all[f];
  return analyzeRepo({
    name: 'platform',
    files: Object.keys(all),
    read: (p) => (change.unread?.includes(p) ? undefined : all[p]),
  });
};
const drift = (after: ReturnType<typeof at>) => diffModels(at(), after).map(describeDrift);

describe('what a check says about files it didn’t read', () => {
  it('reads everything here, and says nothing about it', () => {
    const model = at();
    expect(model.unread).toBeUndefined();
    expect(model.components.some((c) => c.unexplained)).toBe(false);
    expect(describeUnread(model)).toBeNull();
    const orders = model.components.find((c) => c.name === 'orders')!;
    expect(orders.uses).toEqual(['postgres/orders', 'redis', 'stripe']);
    expect(model.components.find((c) => c.name === 'billing')!.uses).toEqual(['sqs/jobs']);
  });

  it('calls what only an unread file showed neither gone nor changed', () => {
    for (const f of Object.keys(PLATFORM)) {
      const after = at({ unread: [f] });
      expect(after.unread, f).toBeDefined();
      expect(drift(after), f).toEqual([]);
      expect(describeUnread(after)).toContain('isn’t reported as gone');
    }
    expect(drift(at({ unread: Object.keys(PLATFORM) }))).toEqual([]);
  });

  it('still reports what’s really gone, read or not elsewhere', () => {
    expect(drift(at({ gone: ['k8s/mailer/mailer.yaml'] }))).toEqual([
      'mailer is gone from the code (k8s/mailer/mailer.yaml)',
    ]);
    const noStripe = {
      'services/orders/package.json': JSON.stringify({
        name: 'orders',
        dependencies: { lib: '1' },
      }),
    };
    expect(
      drift(at({ files: noStripe, unread: ['k8s/store/store.yaml', 'infra/main.tf'] })),
    ).toEqual(['orders no longer calls Stripe']);
    expect(drift(at({ gone: ['infra/main.tf'], unread: ['docker-compose.yml'] }))).toEqual([
      'billing no longer consumes jobs (Amazon SQS queue)',
    ]);
  });

  it('calls nothing gone when the list of files is cut short', () => {
    const after = analyzeRepo({
      name: 'platform',
      files: ['services/orders/package.json'],
      read: (p) => PLATFORM[p],
      partial: true,
    });
    expect(diffModels(at(), after)).toEqual([]);
    expect(describeUnread(after)).toContain('too large to read all of');
  });

  it('knows when Terraform is too large to work through', () => {
    const lots = {
      'many/main.tf': Array.from(
        { length: 200 },
        (_, i) => `resource "aws_sqs_queue" "q${i}" {\ncount = 50\n}`,
      ).join('\n'),
    };
    const after = at({ files: lots });
    expect(after.unread).toEqual(['*.tf']);
    expect(drift(after)).toEqual([]);
  });

  it('keeps to the repository it’s about in a map of several', () => {
    const set = (platform: ReturnType<typeof at>, other: ReturnType<typeof at>) =>
      stitchRepos(
        [
          { repo: 'acme/platform', model: platform },
          { repo: 'acme/other', model: other },
        ],
        'acme',
      );
    const other = at({ gone: ['k8s/mailer/mailer.yaml'] });
    const after = set(at({ unread: ['k8s/mailer/mailer.yaml', 'docker-compose.yml'] }), other);
    expect(after.unread).toEqual(['acme/platform docker-compose.yml', 'acme/platform k8s/mailer/']);
    expect(diffModels(set(at(), at()), after).map(describeDrift)).toEqual([
      'other › mailer is gone from the code (acme/other: k8s/mailer/mailer.yaml)',
    ]);
  });

  it('keeps the list short, as folders', () => {
    const many = Array.from({ length: 5000 }, (_, i) => `k8s/team${i % 40}/app${i}/`);
    expect(shortened([...many, 'go.mod'])).toHaveLength(41);
    expect(shortened([...many, 'go.mod'])).toContain('k8s/team7/');
    expect(shortened(Array.from({ length: 5000 }, (_, i) => `f${i}`))).toEqual(['*']);
    expect(shortened(['a/b/', 'a/b/c.yaml', 'a/c.yaml'])).toEqual(['a/b/', 'a/c.yaml']);
  });
});
