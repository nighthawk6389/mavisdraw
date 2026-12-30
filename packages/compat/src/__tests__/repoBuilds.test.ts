import { describe, expect, it } from 'vitest';
import { analyzeRepo, type RepoModel } from '../repo/analyze';
import { dependenciesIn, nameIn } from '../repo/ecosystems';
import {
  aspireParts,
  goPrograms,
  gradleModules,
  gradleProjectBlocks,
  gradleProjectDeps,
  projectReferences,
} from '../repo/modules';

const analyze = (files: Record<string, string>, name = 'shop') =>
  analyzeRepo({ name, files: Object.keys(files), read: (p) => files[p] });
const named = (model: RepoModel, name: string) => model.components.find((c) => c.name === name);
const using = (model: RepoModel, name: string) =>
  (named(model, name)?.uses ?? []).map((id) => model.resources.find((r) => r.id === id)!.name);
const joined = (model: RepoModel, name: string) =>
  (named(model, name)?.dependsOn ?? []).map(
    (id) => model.components.find((c) => c.id === id)!.name,
  );

describe('dependencies in more build files', () => {
  it('Python: setup.py and a Pipfile', () => {
    expect(
      dependenciesIn('setup.py', `setup(\n  install_requires=[\n "Celery>=5", 'psycopg2',\n ],\n)`),
    ).toEqual(['celery', 'psycopg2']);
    expect(
      dependenciesIn(
        'Pipfile',
        '[packages]\nredis = "*"\n"kafka-python" = "*"\n[dev-packages]\npytest = "*"',
      ),
    ).toEqual(['redis', 'kafka-python']);
  });

  it('Ruby, PHP and Elixir', () => {
    expect(
      dependenciesIn('Gemfile', `gem 'pg', '~> 1.5'\n  gem "sidekiq"\n# gem 'mysql2'`),
    ).toEqual(['pg', 'sidekiq']);
    const composer =
      '{"name":"acme/shop","require":{"php":"^8","ext-json":"*","predis/predis":"^2"}}';
    expect(dependenciesIn('composer.json', composer)).toEqual(['predis/predis']);
    expect(nameIn('composer.json', composer)).toBe('shop');
    const mix = 'def project, do: [app: :shop]\n defp deps do [\n  {:postgrex, "~> 0.17"},\n ]';
    expect(dependenciesIn('mix.exs', mix)).toEqual(['postgrex']);
    expect(nameIn('mix.exs', mix)).toBe('shop');
  });

  it('Go: what a module asks for itself, not what others bring', () => {
    const mod =
      'module x\nrequire (\n github.com/lib/pq v1.10\n github.com/redis/go-redis/v9 v9 // indirect\n)';
    expect(dependenciesIn('go.mod', mod)).toEqual(['github.com/lib/pq']);
  });

  it('half a file, or none of it, is no reason to stop', () => {
    expect(dependenciesIn('composer.json', '{"require":')).toEqual([]);
    expect(nameIn('composer.json', '[]')).toBeUndefined();
    expect(dependenciesIn('setup.py', 'install_requires=[')).toEqual([]);
  });
});

describe('Gradle', () => {
  const settings = `
    include 'clients',
        'connect:api', // the interfaces
        "connect:runtime"
    include(":server")
    project(':server').projectDir = file('core/server')
  `;
  it('the modules a build includes, where each is', () => {
    expect(Array.from(gradleModules(settings))).toEqual([
      [':clients', 'clients'],
      [':connect:api', 'connect/api'],
      [':connect:runtime', 'connect/runtime'],
      [':server', 'core/server'],
    ]);
  });

  it('what each is built with, its tests aside', () => {
    const build = `
      api project(':clients')
      implementation(projects.coreData.api)
      testImplementation project(':test-utils')
      // implementation project(':old')
    `;
    expect(gradleProjectDeps(build)).toEqual([':clients', ':core-data:api']);
    const blocks = gradleProjectBlocks(
      `project(':connect:runtime') {\n dependencies {\n  api project(':connect:api')\n }\n}\nproject(':x') { }`,
    );
    expect(gradleProjectDeps(blocks.get(':connect:runtime')!)).toEqual([':connect:api']);
  });

  it('a map of one: its modules, joined as they’re built', () => {
    const model = analyze({
      'settings.gradle': settings,
      'build.gradle': `project(':connect:runtime') {\n  dependencies {\n    api project(':connect:api')\n    api project(':clients')\n  }\n}`,
      'clients/src/main/java/A.java': '',
      'connect/api/src/main/java/A.java': '',
      'connect/runtime/src/main/java/A.java': '',
      'core/server/build.gradle': `dependencies { implementation project(':clients') }`,
      'core/server/src/main/java/A.java': '',
    });
    const paths = model.components.map((c) => c.path).sort();
    expect(paths).toEqual(['clients', 'connect/api', 'connect/runtime', 'core/server']);
    const runtime = model.components.find((c) => c.path === 'connect/runtime')!;
    expect(runtime.dependsOn.sort()).toEqual(['clients', 'connect/api']);
  });
});

describe('.NET', () => {
  it('the projects one refers to', () => {
    expect(
      projectReferences('<ProjectReference Include="..\\\\Basket.Data\\\\Basket.Data.csproj" />'),
    ).toEqual(['..//Basket.Data//Basket.Data.csproj']);
    expect(projectReferences('<ProjectReference Include="..\\A\\A.csproj" />')).toEqual([
      '../A/A.csproj',
    ]);
  });

  it('what an Aspire host starts, and what it gives each', () => {
    const host = `
      var redis = builder.AddRedis("redis");
      var postgres = builder.AddPostgres("postgres").WithImage("ankane/pgvector");
      var catalogDb = postgres.AddDatabase("catalogdb");
      var basketApi = builder.AddProject<Projects.Basket_API>("basket-api")
        .WithReference(redis);
      var catalogApi = builder.AddProject<Projects.Catalog_API>("catalog-api")
        .WithReference(catalogDb);
      builder.AddProject<Projects.WebApp>("webapp").WithReference(basketApi).WithReference(catalogApi);
    `;
    const parts = new Map(aspireParts(host).map((p) => [p.name, p]));
    expect(parts.get('basket-api')).toMatchObject({ project: 'Basket_API', references: ['redis'] });
    expect(parts.get('catalogdb')).toMatchObject({ technology: 'postgres', database: 'catalogdb' });
    expect(parts.get('webapp')!.references).toEqual(['basket-api', 'catalog-api']);
  });

  it('a map of one', () => {
    const web = '<Project Sdk="Microsoft.NET.Sdk.Web"></Project>';
    const model = analyze(
      {
        'src/App.AppHost/App.AppHost.csproj':
          '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><IsAspireHost>true</IsAspireHost></PropertyGroup></Project>',
        'src/App.AppHost/Program.cs': `
          var redis = builder.AddRedis("redis");
          var basket = builder.AddProject<Projects.Basket_API>("basket-api").WithReference(redis);
          builder.AddProject<Projects.WebApp>("webapp").WithReference(basket);`,
        'src/Basket.API/Basket.API.csproj': web,
        'src/Basket.API/Program.cs': '',
        'src/WebApp/WebApp.csproj': web,
        'src/WebApp/Program.cs': '',
      },
      'store',
    );
    const [basket, webapp] = ['src/Basket.API', 'src/WebApp'].map((path) =>
      model.components.find((c) => c.path === path)!,
    );
    expect(basket.uses).toEqual(['redis']);
    expect(webapp.dependsOn).toEqual([basket.id]);
    // The host starts them; it isn't one of them
    expect(model.components.some((c) => /AppHost/.test(c.path))).toBe(false);
  });
});

describe('Go', () => {
  it('what a module runs, its helpers aside', () => {
    const files = [
      'cmd/server/main.go',
      'cmd/worker/main.go',
      'cmd/gen-docs/main.go',
      'cmd/server/app/run.go',
      'service/history/handler.go',
      'service/history/shard/shard.go',
    ];
    expect(goPrograms(files, '.')).toEqual(['cmd/server', 'cmd/worker', 'service/history']);
    // One program is the module itself
    expect(goPrograms(['cmd/server/main.go'], '.')).toEqual([]);
  });
});

describe('what’s part of the system, and what isn’t', () => {
  const node = (name: string, dependencies = {}) =>
    JSON.stringify({ name, scripts: { start: 'node .' }, dependencies });

  it('a compose file’s infrastructure is a database, not a service of its own', () => {
    const model = analyze({
      'api/package.json': node('api', { pg: '^8' }),
      'api/Dockerfile': 'FROM node',
      'docker-compose.yml': `
services:
  api: { build: ./api, environment: { DATABASE_URL: "postgres://db/orders" } }
  db: { image: "\${DB_IMAGE:-postgres:16}" }
`,
    });
    expect(model.components.map((c) => c.name)).toEqual(['api']);
    expect(using(model, 'api')).toEqual(['orders']);
  });

  it('services that share their settings (<<, extends) are each joined', () => {
    const model = analyze({
      'web/package.json': node('web'),
      'web/Dockerfile': 'FROM node',
      'worker/package.json': node('worker'),
      'worker/Dockerfile': 'FROM node',
      'docker-compose.yml': `
x-shared: &shared
  environment: { REDIS_URL: "redis://cache:6379" }
services:
  web: { <<: *shared, build: ./web }
  worker: { extends: { service: web }, build: ./worker }
  cache: { image: "redis:7" }
`,
    });
    expect(using(model, 'web')).toEqual(['Redis']);
    expect(using(model, 'worker')).toEqual(['Redis']);
  });

  it('frameworks of other languages are named', () => {
    const model = analyze({
      Gemfile: "gem 'rails'\ngem 'pg'",
      'config.ru': '',
      'app/models/user.rb': '',
      Dockerfile: 'FROM ruby',
    });
    expect(model.components[0]).toMatchObject({ name: 'shop', framework: 'Ruby on Rails' });
    expect(using(model, 'shop')).toEqual(['PostgreSQL']);
  });

  it('two of one name are told apart by where they are', () => {
    const model = analyze({
      'package.json': JSON.stringify({ name: 'root', private: true, workspaces: ['a/*', 'b/*'] }),
      'a/api/package.json': node('api'),
      'b/api/package.json': node('api'),
    });
    expect(model.components.map((c) => c.name).sort()).toEqual(['a/api', 'b/api']);
    expect(joined(model, 'a/api')).toEqual([]);
  });
});
