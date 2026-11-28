import { describe, it, expect } from 'vitest';
import { analyzeRepoWithLeads, type RepoLead } from '../repo/analyze';
import { groupIn } from '../repo/ecosystems';
import { addTechnologiesToYaml, parseRules, ruleId } from '../repo/rules';

const snapshot = (files: Record<string, string>, owner?: string) => ({
  name: 'shop',
  owner,
  files: Object.keys(files),
  read: (p: string) => files[p],
});
const pkg = (o: Record<string, unknown>) => JSON.stringify(o);
const show = (leads: RepoLead[]) =>
  leads.map((l) => `${l.kind} ${l.component ?? '-'} ${l.subject}${l.host ? ` @${l.host}` : ''}`);

describe('leads: what the analyzer can’t explain', () => {
  it('in-house libraries no rule knows, by the repository’s own scope', () => {
    const { leads } = analyzeRepoWithLeads(
      snapshot({
        'package.json': pkg({ workspaces: ['apps/*'] }),
        'apps/checkout/package.json': pkg({
          name: '@acme/checkout',
          scripts: { start: 'node .' },
          dependencies: {
            '@acme/ledger-client': '^3',
            '@acme/web-kit': '^1',
            lodash: '^4',
            kafkajs: '^2',
          },
        }),
        'apps/web-kit/package.json': pkg({ name: '@acme/web-kit' }),
      }),
    );
    // lodash is nobody's lead, kafkajs is Kafka, web-kit is ours
    expect(show(leads)).toEqual(['library apps/checkout @acme/ledger-client']);
    expect(leads[0].where).toBe('apps/checkout/package.json');
  });

  it('the owner’s libraries in every ecosystem, and the rules file’s `internal` patterns', () => {
    const { leads } = analyzeRepoWithLeads(
      snapshot(
        {
          'billing/requirements.txt': 'acme-ledger==4\nrequests\ncorp-auth==1\n',
          'orders/go.mod':
            'module github.com/acme/orders\n\nrequire (\n\tgithub.com/acme/ledger-go v1.2.0\n\tgithub.com/google/uuid v1.6.0\n)\n',
          'payments/pom.xml': `<project><groupId>com.acme.payments</groupId><artifactId>payments</artifactId>
            <dependencies>
              <dependency><groupId>com.acme.platform</groupId><artifactId>bus-client</artifactId></dependency>
              <dependency><groupId>org.springframework</groupId><artifactId>spring-web</artifactId></dependency>
            </dependencies></project>`,
          '.mavisdraw/topology.yml': 'internal: ["corp-*"]\n',
        },
        'acme',
      ),
    );
    expect(show(leads).sort()).toEqual([
      'library billing acme-ledger',
      'library billing corp-auth',
      'library orders github.com/acme/ledger-go',
      'library payments com.acme.platform:bus-client',
    ]);
  });

  it('a service running an unknown private image, and settings pointing at hosts that are none of ours', () => {
    const { model, leads } = analyzeRepoWithLeads(
      snapshot({
        'docker-compose.yml': `
services:
  orders:
    build: ./orders
    environment:
      DATABASE_URL: postgres://app:s3cret@db:5432/orders
      LEDGER_URL: http://ledger:8080
      PRICING_API: https://pricing.internal.acme.io/v2
      CALLBACK_URL: http://localhost:3000/cb
  ledger:
    image: registry.acme.io/ledger:4
  proxy:
    image: nginx:1.25
  db:
    image: postgres:16
`,
        'orders/package.json': pkg({ name: 'orders', scripts: { start: 'node .' } }),
      }),
    );
    expect(show(leads)).toEqual([
      'address orders LEDGER_URL @ledger',
      'address orders PRICING_API @pricing.internal.acme.io',
      'image - registry.acme.io/ledger:4',
    ]);
    // What runs at the address, never the setting's value
    expect(leads[0]).toMatchObject({
      where: 'docker-compose.yml',
      image: 'registry.acme.io/ledger:4',
    });
    expect(JSON.stringify(leads)).not.toContain('s3cret');
    expect(JSON.stringify(leads)).not.toContain('/v2');
    // The database is explained, so the model has it and the leads don't
    expect(model.resources.map((r) => r.id)).toEqual(['postgres/orders']);
  });

  it('a service connected to nothing at all (its code knows what it talks to)', () => {
    const { leads } = analyzeRepoWithLeads(
      snapshot({
        'package.json': pkg({ workspaces: ['apps/*', 'packages/*'] }),
        'apps/search/package.json': pkg({ name: 'search', scripts: { start: 'node .' } }),
        'apps/web/package.json': pkg({
          name: 'web',
          scripts: { dev: 'vite' },
          dependencies: { kit: 'workspace:*' },
        }),
        'packages/kit/package.json': pkg({ name: 'kit' }),
      }),
    );
    expect(show(leads)).toEqual(['unconnected apps/search search']);
  });

  it('the analysis is the same with or without leads', async () => {
    const { analyzeRepo } = await import('../repo/analyze');
    const s = snapshot(
      {
        'apps/a/package.json': pkg({ name: 'a', dependencies: { pg: '^8', '@acme/x': '1' } }),
      },
      'acme',
    );
    expect(analyzeRepoWithLeads(s).model).toEqual(analyzeRepo(s));
  });
});

describe('reading the rules and build files for leads', () => {
  it('`internal` patterns are read from the rules file', () => {
    expect(parseRules('internal: ["@acme/*", "com.acme.*"]\n').rules.internal).toEqual([
      '@acme/*',
      'com.acme.*',
    ]);
    expect(parseRules('technologies: []\n').rules.internal).toEqual([]);
  });

  it('a pom’s own groupId, or its parent’s', () => {
    expect(
      groupIn(
        '<project><parent><groupId>com.acme</groupId></parent><groupId>com.acme.orders</groupId></project>',
      ),
    ).toBe('com.acme.orders');
    expect(
      groupIn(
        '<project><parent><groupId>com.acme</groupId></parent><artifactId>x</artifactId><dependencies><dependency><groupId>org.x</groupId></dependency></dependencies></project>',
      ),
    ).toBe('com.acme');
  });
});

describe('writing what an investigation learned into the rules file', () => {
  const ledger = {
    id: 'ledger',
    name: 'Ledger',
    kind: 'external' as const,
    packages: ['@acme/ledger-client'],
    images: [],
  };

  it('starts a new file that reads back as the same rules', () => {
    const text = addTechnologiesToYaml(null, [ledger]);
    expect(text).toMatch(/^# How MavisDraw recognises technology/);
    const { rules, problems } = parseRules(text);
    expect(problems).toEqual([]);
    expect(rules.technologies).toEqual([
      expect.objectContaining({
        id: 'ledger',
        name: 'Ledger',
        kind: 'external',
        packages: ['@acme/ledger-client'],
      }),
    ]);
    // Empty pattern lists are left out
    expect(text).not.toContain('images');
  });

  it('keeps what the file already says, comments included, and replaces a rule with the same id', () => {
    const existing = `# Our in-house tech
internal: ["@acme/*"]
technologies:
  # the bus
  - id: acmebus
    name: AcmeBus
    kind: queue
  - id: ledger
    name: Old ledger
    kind: datastore
ignore:
  - tools/*
`;
    const text = addTechnologiesToYaml(existing, [ledger]);
    expect(text).toContain('# Our in-house tech');
    expect(text).toContain('# the bus');
    const { rules } = parseRules(text);
    expect(rules.technologies.map((t) => `${t.id} ${t.name}`)).toEqual([
      'acmebus AcmeBus',
      'ledger Ledger',
    ]);
    expect(rules.internal).toEqual(['@acme/*']);
    expect(rules.ignore).toEqual(['tools/*']);
  });

  it('won’t write over a file it can’t read', () => {
    expect(() => addTechnologiesToYaml('technologies: [', [ledger])).toThrow(/isn't valid YAML/);
    expect(() => addTechnologiesToYaml('- just\n- a list\n', [ledger])).toThrow(/isn't a map/);
  });

  it('names rules after their technology', () => {
    expect(ruleId('Acme Bus (v2)')).toBe('acme-bus-v2');
    expect(ruleId('***')).toBe('technology');
  });
});
