#!/usr/bin/env node
// World Content Registry CLI.
//
//   node tools/world-content/src/cli.mjs validate [catalog] [--json] [--report <file>] [--strict]
//   node tools/world-content/src/cli.mjs list [catalog] [--type <t>] [--scene <id>] [--tag <t>] [--status <s>]
//   node tools/world-content/src/cli.mjs inspect <id> [catalog]
//   node tools/world-content/src/cli.mjs graph [catalog] [--json] [--path <from> <to>]
//   node tools/world-content/src/cli.mjs hash [catalog]
//   node tools/world-content/src/cli.mjs export-summary [catalog] [--out <file>]
//   node tools/world-content/src/cli.mjs export [catalog] --out <file>
//
// Exit codes
//   0  success
//   1  blocking validation errors
//   2  usage error / unknown command / unknown id
//   3  catalog cannot be loaded or written
//
// Every command except `validate` refuses to run on a catalog with blocking
// errors: `list`, `inspect`, `graph`, `hash`, `export-summary` and `export` all go
// through loadValidatedCatalog(), the same entry point consumer code must use.
// `export` additionally writes nothing when validation fails.

import { writeFile, rename, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CatalogValidationError, loadValidatedCatalog } from './pipeline.mjs';
import {
  CONTRACT_VERSION,
  createWorldService,
  exportBundle,
  renderGraphReport,
  renderInspection,
  renderList,
  renderValidationReport,
  summarize,
} from './index.mjs';

const USAGE = `World Content Registry — NÉMESIS CUBA

Usage:
  cli.mjs validate [catalog] [--json] [--report <file>] [--strict]
  cli.mjs list [catalog] [--type <t>] [--scene <id>] [--tag <t>] [--status <s>]
  cli.mjs inspect <id> [catalog]
  cli.mjs graph [catalog] [--json] [--path <from> <to>]
  cli.mjs hash [catalog]
  cli.mjs export-summary [catalog] [--out <file>]
  cli.mjs export [catalog] --out <file>

catalog defaults to data/camaguey-demo (a directory with catalog.json, or a
single .json bundle file).

--strict  treat warnings as blocking (exit 1)
`;

async function atomicWriteFile(filePath, content) {
  if (typeof filePath !== 'string' || filePath.includes('\u0000')) {
    throw new Error('invalid output path');
  }
  const resolved = path.resolve(filePath);
  const directory = path.dirname(resolved);
  await mkdir(directory, { recursive: true });
  const tempPath = `${resolved}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tempPath, content, 'utf8');
  await rename(tempPath, resolved);
}

export async function main(argv = process.argv.slice(2), io = defaultIo()) {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h' || command === 'help') {
    io.out(USAGE);
    return command ? 0 : 2;
  }

  const parsed = parseArgs(rest);
  if (parsed.error) {
    io.err(`error: ${parsed.error}\n`);
    io.err(USAGE);
    return 2;
  }

  try {
    switch (command) {
      case 'validate':
        return await commandValidate(parsed, io);
      case 'list':
        return await commandList(parsed, io);
      case 'inspect':
        return await commandInspect(parsed, io);
      case 'graph':
        return await commandGraph(parsed, io);
      case 'hash':
        return await commandHash(parsed, io);
      case 'export-summary':
        return await commandExportSummary(parsed, io);
      case 'export':
        return await commandExport(parsed, io);
      default:
        io.err(`error: unknown command "${command}"\n`);
        io.err(USAGE);
        return 2;
    }
  } catch (error) {
    if (error instanceof CatalogValidationError || error?.code === 'BLOCKING_ERRORS') {
      io.err(`error: ${error.message}\n`);
      return 1;
    }
    if (
      error?.name === 'CatalogFormatError' ||
      error?.code === 'READ_FAILED' ||
      error?.code === 'NOT_FOUND'
    ) {
      io.err(`error: ${error.message}\n`);
      return 3;
    }
    io.err(`error: ${error?.message ?? error}\n`);
    if (process.env.WORLD_DEBUG) io.err(`${error?.stack ?? ''}\n`);
    return 3;
  }
}

function parseArgs(args) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--') {
      positional.push(...args.slice(i + 1));
      break;
    }
    if (arg.startsWith('--')) {
      const [name, inline] = arg.slice(2).split('=');
      if (inline !== undefined) {
        flags[name] = inline;
        continue;
      }
      if (['json', 'strict', 'help'].includes(name)) {
        flags[name] = true;
        continue;
      }
      if (['out', 'report', 'type', 'scene', 'tag', 'status'].includes(name)) {
        if (args[i + 1] === undefined) return { error: `--${name} needs a value` };
        flags[name] = args[i + 1];
        i += 1;
        continue;
      }
      if (name === 'path') {
        if (args[i + 1] === undefined || args[i + 2] === undefined)
          return { error: '--path needs <from> <to>' };
        flags.path = [args[i + 1], args[i + 2]];
        i += 2;
        continue;
      }
      return { error: `unknown option --${name}` };
    }
    positional.push(arg);
  }
  return { positional, flags };
}

async function commandValidate({ positional, flags }, io) {
  const validated = await loadValidatedCatalog(positional[0], { allowInvalid: true });
  const { validation, graph, hash, bundle } = validated;

  if (flags.json) {
    io.out(
      `${JSON.stringify(
        {
          catalog: bundle.id,
          schemaVersion: validated.schemaVersion,
          catalogRole: validated.catalogRole,
          contentHash: hash,
          counts: validation.counts,
          findings: validation.findings,
        },
        null,
        2,
      )}\n`,
    );
  } else {
    const report = renderValidationReport({
      bundle,
      validation,
      contentHash: hash,
      source: validated.source,
      graph,
    });
    if (flags.report) {
      await atomicWriteFile(path.resolve(flags.report), report);
      io.out(`Report written to ${flags.report}\n`);
    } else {
      io.out(report);
    }
  }

  if (!validation.valid) return 1;
  if (flags.strict && validation.counts.warnings > 0) {
    io.err(`error: --strict and the catalog has ${validation.counts.warnings} warning(s)\n`);
    return 1;
  }
  return 0;
}

async function commandList({ positional, flags }, io) {
  const validated = await loadValidatedCatalog(positional[0]);
  const service = createWorldService(validated);
  const entries = service.listLocations({
    type: flags.type,
    sceneId: flags.scene,
    tag: flags.tag,
    status: flags.status,
  });
  if (flags.json) io.out(`${JSON.stringify(entries, null, 2)}\n`);
  else io.out(renderList(entries));
  return 0;
}

async function commandInspect({ positional }, io) {
  if (positional.length === 0) {
    io.err('error: inspect needs a location id\n');
    return 2;
  }
  const [id, catalogPath] = positional;
  const validated = await loadValidatedCatalog(catalogPath);
  const service = createWorldService(validated);
  try {
    io.out(renderInspection(service, id));
  } catch (error) {
    if (error?.code === 'UNKNOWN_LOCATION') {
      io.err(`error: ${error.message}\n`);
      return 2;
    }
    throw error;
  }
  return 0;
}

async function commandGraph({ positional, flags }, io) {
  const validated = await loadValidatedCatalog(positional[0]);
  const { graph, validation } = validated;
  if (flags.path) {
    const [from, to] = flags.path;
    const result = graph.shortestPath(from, to);
    if (flags.json) io.out(`${JSON.stringify(result, null, 2)}\n`);
    else if (result.reachable) {
      io.out(
        `Path ${from} -> ${to}\n  ${result.path.join(' -> ')}\n  abstract distance: ${result.distance}\n`,
      );
    } else io.out(`No directed path from ${from} to ${to} (${result.reason})\n`);
    return result.reachable ? 0 : 1;
  }
  if (flags.json) io.out(`${JSON.stringify(graph.toJSON(), null, 2)}\n`);
  else {
    io.out(renderGraphReport(graph));
    const routeFindings = validation.findings.filter((f) =>
      /^ROUTE|^PORTAL|^CYCLE|^DISCONNECTED|^ISOLATED|^DUPLICATE_CONNECTION|^SELF/.test(f.code),
    );
    if (routeFindings.length) {
      io.out(`Route findings: ${routeFindings.length}\n`);
      for (const f of routeFindings) io.out(`  [${f.severity}] ${f.code}: ${f.message}\n`);
    }
  }
  return 0;
}

async function commandHash({ positional }, io) {
  const validated = await loadValidatedCatalog(positional[0]);
  io.out(`${validated.hash}  ${validated.bundle.id}\n`);
  return 0;
}

async function commandExportSummary({ positional, flags }, io) {
  const validated = await loadValidatedCatalog(positional[0]);
  const summary = summarize(validated.bundle, validated.validation);
  summary.contractVersion = CONTRACT_VERSION;
  summary.catalogRole = validated.catalogRole;
  const text = `${JSON.stringify(summary, null, 2)}\n`;
  if (flags.out) {
    await atomicWriteFile(path.resolve(flags.out), text);
    io.out(`Summary written to ${flags.out}\n`);
  } else io.out(text);
  return 0;
}

async function commandExport({ positional, flags }, io) {
  if (!flags.out) {
    io.err('error: export needs --out <file>\n');
    return 2;
  }
  const validated = await loadValidatedCatalog(positional[0]);
  const bundle = exportBundle(validated.bundle);
  await atomicWriteFile(path.resolve(flags.out), `${JSON.stringify(bundle, null, 2)}\n`);
  io.out(
    `Exported ${bundle.id} (${validated.validation.counts.locations} locations, ${validated.validation.counts.scenes} scenes, ${validated.validation.counts.connections} connections) to ${flags.out}\n`,
  );
  io.out(`content sha256: ${validated.hash}\n`);
  return 0;
}

function defaultIo() {
  return {
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
  };
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  try {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();
if (isDirectRun) {
  main().then((code) => {
    process.exitCode = code;
  });
}
