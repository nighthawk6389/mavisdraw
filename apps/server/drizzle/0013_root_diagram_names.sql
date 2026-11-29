-- A project's top level is called after the project, not "Root Diagram"
UPDATE "diagrams" SET "title" = "projects"."name"
FROM "projects"
WHERE "projects"."root_diagram_id" = "diagrams"."id" AND "diagrams"."title" = 'Root Diagram';
