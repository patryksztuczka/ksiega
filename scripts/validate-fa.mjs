import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, realpathSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { repositoryRoot } from "./dev-ports.mjs";

const SAMPLES_DIRECTORY = join("packages", "core", "src", "accounting", "fa3-samples");

const MINIMUM_SAMPLES = 5;

function validateXml(root, xmlFilePaths) {
  const xsdDir = join(root, "tools", "fa-xsd");
  const schemaPath = join(xsdDir, "Schemat_FA_3_v1-0E.xsd");
  const catalogPath = join(xsdDir, "catalog.xml");

  const binary = process.env["XMLLINT_BIN"] ?? "xmllint";
  const args = ["--noout", "--nonet", "--schema", schemaPath, ...xmlFilePaths];

  const result = spawnSync(binary, args, {
    cwd: root,
    env: { ...process.env, XML_CATALOG_FILES: catalogPath },
    encoding: "utf8",
  });

  if (result.error) {
    process.stderr.write(`fa:validate: xmllint is not available: ${result.error.message}\n`);

    return 1;
  }

  if (result.stdout) process.stdout.write(result.stdout);

  if (result.stderr) process.stderr.write(result.stderr);

  return result.status ?? 1;
}

function sampleFiles(root) {
  const directory = join(root, SAMPLES_DIRECTORY);

  if (!existsSync(directory)) return [];

  return readdirSync(directory)
    .filter((name) => name.endsWith(".xml"))
    .toSorted((left, right) => left.localeCompare(right))
    .map((name) => join(SAMPLES_DIRECTORY, name));
}

function main(argv) {
  const root = repositoryRoot();
  const target = argv[0];

  if (target === undefined || target === "--help" || target === "-h") {
    process.stderr.write(
      "Usage: pnpm fa:validate <path-to-FA_3.xml>...\n       pnpm check:fa-xsd\n",
    );

    return 1;
  }

  if (target === "--samples") {
    const samples = sampleFiles(root);

    if (samples.length < MINIMUM_SAMPLES) {
      process.stderr.write(
        `check:fa-xsd: expected at least ${String(MINIMUM_SAMPLES)} FA(3) samples in ${SAMPLES_DIRECTORY}, found ${String(samples.length)}\n`,
      );

      return 1;
    }

    return validateXml(root, samples);
  }

  const missing = argv.map((path) => resolve(path)).filter((path) => !existsSync(path));

  if (missing.length > 0) {
    process.stderr.write(`fa:validate: file not found: ${missing.join(", ")}\n`);

    return 1;
  }

  return validateXml(
    root,
    argv.map((path) => relative(root, resolve(path))),
  );
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
