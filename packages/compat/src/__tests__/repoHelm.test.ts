import { describe, it, expect } from 'vitest';
import { analyzeRepo, isManifest, type RepoModel } from '../repo';
import { dict, parseTemplate, Renderer, toData } from '../repo/gotemplate';
import { isHelmFile } from '../repo/helm';

function render(template: string, data: unknown = {}, left = 1_000_000): string {
  const defines = new Map();
  const nodes = parseTemplate(template, defines);
  return new Renderer(defines, { left }).render(nodes, toData(data, { left: 100_000 }));
}

describe('Go templates, as charts use them', () => {
  it('prints values, with trimming, pipelines and defaults', () => {
    const data = { Values: { name: 'orders', port: 8080, tag: '', list: ['a', 'b'] } };
    expect(render('x: {{ .Values.name }}:{{ .Values.port }}', data)).toBe('x: orders:8080');
    expect(render('a\n  {{- /* a }} comment */ -}}\n b', data)).toBe('ab');
    expect(render('{{ .Values.tag | default "latest" | quote }}', data)).toBe('"latest"');
    expect(render('{{ .Values.no.such.thing }}|{{ "a}}b" }}', data)).toBe('|a}}b');
    expect(render('{{ printf "%s-%d" .Values.name 3 | trunc 7 | upper }}', data)).toBe('ORDERS-');
    expect(render('{{ (index .Values.list 1) }}{{ len .Values.list }}', data)).toBe('b2');
  });

  it('branches, loops and keeps variables in their blocks', () => {
    const data = { a: { x: 1, y: 2 }, on: false, names: ['p', 'q'] };
    expect(render('{{ if .on }}1{{ else if .a }}2{{ else }}3{{ end }}', data)).toBe('2');
    expect(render('{{ range $k, $v := .a }}{{ $k }}={{ $v }};{{ end }}', data)).toBe('x=1;y=2;');
    expect(render('{{ range .none }}x{{ else }}none{{ end }}', data)).toBe('none');
    expect(
      render(
        '{{ $n := 0 }}{{ range .names }}{{ $n = add $n 1 }}{{ $n := 9 }}{{ end }}{{ $n }}',
        data,
      ),
    ).toBe('2');
    expect(render('{{ with .a }}{{ .x }}{{ $.on }}{{ end }}', data)).toBe('1false');
    expect(
      render('{{ range .names }}{{ if eq . "q" }}{{ break }}{{ end }}{{ . }}{{ end }}', data),
    ).toBe('p');
    expect(render('{{ and .a .on }}|{{ or .on "x" }}|{{ not .on }}', data)).toBe('false|x|true');
  });

  it('includes named templates, and values as YAML', () => {
    const t = `{{- define "labels" -}}
app: {{ .name }}
{{- end -}}
metadata:
  labels:
    {{- include "labels" . | nindent 4 }}
  env:
    {{- toYaml .env | nindent 4 }}
  more: {{ tpl .t . }}`;
    expect(render(t, { name: 'x', env: { B: 1, A: 'two' }, t: '{{ .name }}!' })).toBe(
      'metadata:\n  labels:\n    app: x\n  env:\n    A: two\n    B: 1\n  more: x!',
    );
  });

  it('gives up on what’s endless, deep or huge', () => {
    const loop = '{{ define "a" }}{{ include "a" . }}{{ end }}{{ include "a" . }}';
    expect(() => render(loop)).toThrow();
    expect(() => render(`${'{{ if 1 }}'.repeat(5000)}${'{{ end }}'.repeat(5000)}`)).toThrow();
    expect(() => render(`{{ ${'('.repeat(9000)}1${')'.repeat(9000)} }}`)).toThrow();
    expect(() => render('{{ if .a }}never ended')).toThrow();
    const nested = '{{ range until 2000 }}'.repeat(5) + 'x' + '{{ end }}'.repeat(5);
    const doubling = `{{ $x := "aaaaaaaaaa" }}{{ range until 100 }}{{ $x = print $x $x }}{{ end }}`;
    const growing = `{{ $x := list 1 }}{{ range until 100 }}{{ $x = concat $x $x }}{{ end }}`;
    const shared = `{{ $x := dict }}{{ range until 60 }}{{ $x = dict "a" $x "b" $x }}{{ end }}{{ toYaml $x }}`;
    const json = shared.replace('toYaml', 'toJson');
    const lists = `{{ $x := list 1 }}{{ range until 60 }}{{ $x = list $x $x }}{{ end }}{{ $x }}{{ quote $x }}`;
    const merged = `{{ $x := dict "k" 1 }}{{ range until 60 }}{{ $x = dict "a" $x "b" $x }}{{ end }}{{ merge $x $x | len }}{{ deepCopy $x | len }}`;
    const wide = `{{ $x := "\\n" }}{{ range until 30 }}{{ $x = $x | replace "\\n" "\\n\\n" | indent 200 }}{{ end }}`;
    for (const t of [nested, doubling, growing, shared, json, lists, merged, wide]) {
      const from = performance.now();
      try {
        render(t);
      } catch {
        // Stopping is fine; hanging isn't
      }
      expect(performance.now() - from, t.slice(0, 60)).toBeLessThan(1500);
    }
  });

  it('can’t be used to reach the program running it', () => {
    expect(
      render('{{ .constructor }}{{ .a.__proto__ }}{{ constructor }}{{ toString.name }}', { a: {} }),
    ).toBe('');
    render('{{ $x := set (dict) "__proto__" (dict "polluted" "yes") }}');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(dict())).toBeNull();
  });
});

const HELPERS = `
{{- define "app.fullname" -}}
{{- if .Values.fullnameOverride -}}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- $name := default .Chart.Name .Values.nameOverride -}}
{{- if contains $name .Release.Name -}}
{{- .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}
{{- end -}}
{{- define "app.labels" -}}
app.kubernetes.io/name: {{ .Chart.Name }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}`;
const DEPLOYMENT = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ include "app.fullname" . }}
spec:
  {{- if not .Values.autoscaling.enabled }}
  replicas: {{ .Values.replicaCount }}
  {{- end }}
  template:
    metadata:
      labels: {{- include "app.labels" . | nindent 8 }}
    spec:
      containers:
        - name: {{ .Chart.Name }}
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag | default .Chart.AppVersion }}"
          {{- with .Values.env }}
          env:
            {{- range $name, $value := . }}
            - name: {{ $name }}
              value: {{ $value | quote }}
            {{- end }}
          {{- end }}
          envFrom:
            - configMapRef:
                name: {{ include "app.fullname" . }}-config
            - secretRef:
                name: {{ include "app.fullname" . }}
`;
const CONFIG = `apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ include "app.fullname" . }}-config
data:
  KAFKA_BROKERS: {{ .Release.Name }}-kafka:9092
  ORDERS_PRODUCER_TOPIC: {{ .Values.topic }}
---
apiVersion: v1
kind: Secret
metadata:
  name: {{ include "app.fullname" . }}
stringData:
  DATABASE_URL: "postgres://app:{{ .Values.dbPassword }}@{{ .Release.Name }}-postgresql:5432/{{ .Values.database }}"
`;
const SERVICE = `apiVersion: v1
kind: Service
metadata:
  name: {{ include "app.fullname" . }}-svc
spec:
  selector: {{- include "app.labels" . | nindent 4 }}
`;

const analyze = (files: Record<string, string>): RepoModel =>
  analyzeRepo({ name: 'shop', files: Object.keys(files), read: (p) => files[p] });
const linksOf = (m: RepoModel, name: string) =>
  m.components
    .find((c) => c.name === name)
    ?.links?.map((l) => `${l.how} ${l.to}`)
    .sort();

const ORDERS: Record<string, string> = {
  'services/orders/package.json': JSON.stringify({ name: 'orders' }),
  'charts/orders/Chart.yaml': `apiVersion: v2
name: orders
appVersion: "1.4"
dependencies:
  - name: postgresql
    version: 15.x.x
    repository: https://charts.bitnami.com/bitnami
    condition: postgresql.enabled
  - name: kafka
    repository: oci://registry-1.docker.io/bitnamicharts
  - name: redis
    repository: https://charts.bitnami.com/bitnami
    condition: redis.enabled
`,
  'charts/orders/values.yaml': `
replicaCount: 1
image: { repository: ghcr.io/acme/orders, tag: "" }
autoscaling: { enabled: false }
topic: order-placed-dev
database: orders
dbPassword: hunter2
env:
  PAYMENTS_URL: http://payments-svc.shop.svc.cluster.local:8080
postgresql: { enabled: true }
redis: { enabled: false }
`,
  'charts/orders/values-prod.yaml': 'topic: order-placed\n',
  'charts/orders/templates/_helpers.tpl': HELPERS,
  'charts/orders/templates/deployment.yaml': DEPLOYMENT,
  'charts/orders/templates/config.yaml': CONFIG,
  'charts/orders/templates/service.yaml': SERVICE,
  'charts/payments/Chart.yaml': 'name: payments\nversion: 1.0.0\n',
  'charts/payments/values.yaml': 'image: { repository: acme/payments }\nautoscaling: {}\n',
  'charts/payments/templates/_helpers.tpl': HELPERS,
  'charts/payments/templates/deployment.yaml': DEPLOYMENT,
  'charts/payments/templates/service.yaml': SERVICE,
};

describe('Helm charts on the map', () => {
  it('are rendered with their (production) values, and joined to the code', () => {
    const model = analyze(ORDERS);
    expect(model.components.map((c) => c.id).sort()).toEqual([
      'charts/payments/templates/deployment.yaml#payments',
      'services/orders',
    ]);
    expect(linksOf(model, 'orders')).toEqual([
      'calls charts/payments/templates/deployment.yaml#payments',
      'publishes kafka/order-placed',
      'reads-writes postgres/orders',
    ]);
    // Redis is off, and the password stays where it was
    expect(model.resources.map((r) => r.id).sort()).toEqual([
      'kafka/order-placed',
      'postgres/orders',
    ]);
    expect(JSON.stringify(model)).not.toContain('hunter2');
  });

  it('an umbrella chart passes values to the charts inside it, and those it points at', () => {
    const files: Record<string, string> = {
      'deploy/shop/Chart.yaml': `name: shop
dependencies:
  - name: common
    repository: file://../common
  - name: service
    alias: billing
    repository: file://../service
  - name: service
    alias: mailer
    repository: file://../service
  - name: mongodb
    repository: https://charts.bitnami.com/bitnami
`,
      'deploy/shop/values.yaml': `
global: { broker: amqp://shop-rabbitmq:5672 }
billing:
  image: { repository: acme/billing }
  env: { INVOICE_OUT_QUEUE: invoices }
mailer:
  image: { repository: acme/mailer }
  env: { INVOICE_IN_QUEUE: invoices }
web:
  greeting: hello
`,
      'deploy/shop/charts/web/Chart.yaml': 'name: web',
      'deploy/shop/charts/web/values.yaml': 'image: { repository: acme/web }\nautoscaling: {}',
      'deploy/shop/charts/web/templates/deployment.yaml': DEPLOYMENT,
      'deploy/common/Chart.yaml': 'name: common\ntype: library',
      'deploy/common/templates/_helpers.tpl': HELPERS,
      'deploy/service/Chart.yaml': 'name: service',
      'deploy/service/values.yaml': 'autoscaling: {}',
      'deploy/service/templates/_h.tpl': HELPERS,
      'deploy/service/templates/deployment.yaml': DEPLOYMENT.replace(
        'env:\n            {{- range',
        'env:\n            - { name: RABBITMQ_URL, value: "{{ $.Values.global.broker }}" }\n            {{- range',
      ),
    };
    const model = analyze(files);
    expect(model.components.map((c) => c.name).sort()).toEqual(['billing', 'mailer', 'web']);
    expect(linksOf(model, 'billing')).toEqual(['publishes rabbitmq/invoices']);
    expect(linksOf(model, 'mailer')).toEqual(['consumes rabbitmq/invoices']);
  });

  it('a chart in a service’s folder is that service’s; one from elsewhere is known by its values', () => {
    const model = analyze({
      'apps/ledger-api/package.json': JSON.stringify({ name: '@shop/ledger-api' }),
      'apps/ledger-api/helm/Chart.yaml': `name: app
dependencies:
  - { name: acme-service, repository: "https://charts.acme.io" }`,
      'apps/ledger-api/helm/values.yaml': `
acme-service:
  image: { repository: registry.acme.io/platform/ledger-api }
  extraEnvVars:
    - { name: REDIS_URL, value: "redis://cache:6379" }`,
      'apps/site/package.json': JSON.stringify({ name: 'site' }),
      'apps/site/chart/Chart.yaml': 'name: frontend',
      'apps/site/chart/values.yaml': 'image: acme/web\n',
      'apps/site/chart/templates/all.yaml': `{{ include "missing.library" . }}
kind: Deployment
metadata: { name: frontend }
spec: { template: { spec: { containers: [ { image: x, env: [ { name: API, value: "http://ledger-api:80" } ] } ] } } }`,
    });
    expect(model.components.map((c) => c.id).sort()).toEqual(['apps/ledger-api', 'apps/site']);
    expect(linksOf(model, 'ledger-api')).toEqual(['caches redis']);
  });

  it('knows which files to read', () => {
    for (const f of [
      'charts/orders/Chart.yaml',
      'charts/orders/values.yaml',
      'charts/orders/values-prod.yaml',
      'charts/orders/templates/deployment.yaml',
      'charts/orders/templates/_helpers.tpl',
    ])
      expect(isManifest(f), f).toBe(true);
    for (const f of [
      'charts/orders/values-dev.yaml',
      'charts/orders/templates/NOTES.txt',
      'charts/orders/templates/hpa.yaml',
      'charts/orders/templates/tests/test-connection.yaml',
      'charts/orders/crds/x.yaml',
    ])
      expect(isHelmFile(f), f).toBe(false);
  });

  it('charts that bring each other along, or never end, don’t hold up the rest', () => {
    const model = analyze({
      ...ORDERS,
      'charts/a/Chart.yaml': 'name: a\ndependencies: [{ name: b, repository: "file://../b" }]',
      'charts/b/Chart.yaml': 'name: b\ndependencies: [{ name: a, repository: "file://../a" }]',
      'charts/z/Chart.yaml': 'name: z',
      'charts/z/templates/x.yaml': `${'{{ range until 2000 }}'.repeat(4)}x${'{{ end }}'.repeat(4)}`,
      'charts/y/Chart.yaml': 'name: [oops',
      'charts/y/templates/x.yaml': '{{ if }}',
    });
    expect(linksOf(model, 'orders')).toContain('publishes kafka/order-placed');
  });
});

describe('Kubernetes manifests applied together', () => {
  it('a Service and a ConfigMap in other files of the folder count', () => {
    const model = analyze({
      'k8s/api.yaml': `kind: Deployment
metadata: { name: api }
spec:
  template:
    metadata: { labels: { app: api } }
    spec:
      containers:
        - image: acme/api
          env:
            - name: REDIS_HOST
              valueFrom: { configMapKeyRef: { name: shared, key: cache } }
            - name: DATABASE_URL
              valueFrom: { secretKeyRef: { name: db, key: url } }`,
      'k8s/shared.yaml':
        'kind: ConfigMap\nmetadata: { name: shared }\ndata: { cache: "cache:6379" }',
      'k8s/service.yaml':
        'kind: Service\nmetadata: { name: api-http }\nspec: { selector: { app: api } }',
      'k8s/web.yaml': `kind: Deployment
metadata: { name: web }
spec: { template: { spec: { containers: [ { image: acme/web, env: [ { name: API, value: "http://api-http" } ] } ] } } }`,
    });
    expect(linksOf(model, 'api')).toEqual(['caches redis', 'reads-writes postgres']);
    expect(linksOf(model, 'web')).toEqual(['calls k8s/api.yaml#api']);
  });

  it('what tests and examples run isn’t part of the system', () => {
    const model = analyze({
      'package.json': JSON.stringify({ name: 'shop' }),
      'tests/docker-compose.yml': 'services: { db: { image: mysql:8 } }',
      'examples/k8s/x.yaml':
        'kind: Deployment\nmetadata: { name: sample }\nspec: { template: { spec: { containers: [ { image: a/b } ] } } }',
      'e2e/.env.example': 'REDIS_URL=redis://localhost',
    });
    expect(model.components.map((c) => c.name)).toEqual(['shop']);
    expect(model.resources).toEqual([]);
  });
});
