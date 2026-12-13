import { spawnSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { repositoryRoot } from "./dev-ports.mjs";

const SAMPLE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<JPK xmlns="http://jpk.mf.gov.pl/wzor/2024/10/30/10301/" xmlns:etd="http://crd.gov.pl/xml/schematy/dziedzinowe/mf/2022/01/05/eD/DefinicjeTypy/">
  <Naglowek>
    <KodFormularza kodSystemowy="JPK_EWP (4)" wersjaSchemy="1-0">JPK_EWP</KodFormularza>
    <WariantFormularza>4</WariantFormularza>
    <CelZlozenia>1</CelZlozenia>
    <DataWytworzeniaJPK>2026-12-13T15:00:00Z</DataWytworzeniaJPK>
    <DataOd>2026-01-01</DataOd>
    <DataDo>2026-12-31</DataDo>
    <KodUrzedu>1435</KodUrzedu>
  </Naglowek>
  <Podmiot1 rola="Podatnik">
    <OsobaFizyczna>
      <etd:NIP>5261040828</etd:NIP>
      <etd:ImiePierwsze>Jan</etd:ImiePierwsze>
      <etd:Nazwisko>Kowalski</etd:Nazwisko>
      <etd:DataUrodzenia>1990-05-15</etd:DataUrodzenia>
      <Email>jan@example.com</Email>
    </OsobaFizyczna>
    <Kasowy_PIT>1</Kasowy_PIT>
  </Podmiot1>
  <EWPWiersz>
    <K_1>1</K_1>
    <K_2>2026-02-05</K_2>
    <K_3>2026-01-31</K_3>
    <K_4>FV/2026/01/001</K_4>
    <K_5>5261040828-20260131-ABCDEF-123456-AB</K_5>
    <K_6>PL</K_6>
    <K_7>5252344078</K_7>
    <K_8>10000.50</K_8>
    <K_9>12</K_9>
    <K_10>Usługi programistyczne</K_10>
  </EWPWiersz>
  <EWPWiersz>
    <K_1>2</K_1>
    <K_2>2026-03-05</K_2>
    <K_3>2026-02-15</K_3>
    <K_4>FK/2026/02/001</K_4>
    <K_8>-1000.50</K_8>
    <K_9>8.5</K_9>
  </EWPWiersz>
  <EWPCtrl>
    <LiczbaWierszy>2</LiczbaWierszy>
    <SumaPrzychodow>9000.00</SumaPrzychodow>
  </EWPCtrl>
</JPK>
`;

function validateXml(root, xmlFilePath, stdinXml) {
  const xsdDir = join(root, "tools", "jpk-xsd");
  const schemaPath = join(xsdDir, "Schemat_JPK_EWP_4_v1-0.xsd");
  const catalogPath = join(xsdDir, "catalog.xml");

  const binary = process.env["XMLLINT_BIN"] ?? "xmllint";
  const args = ["--noout", "--nonet", "--schema", schemaPath, xmlFilePath ?? "-"];

  const result = spawnSync(binary, args, {
    cwd: root,
    env: { ...process.env, XML_CATALOG_FILES: catalogPath },
    input: stdinXml,
    encoding: "utf8",
  });

  if (result.error) {
    process.stderr.write(`jpk:validate: xmllint is not available: ${result.error.message}\n`);

    return 1;
  }

  if (result.stdout) process.stdout.write(result.stdout);

  if (result.stderr) process.stderr.write(result.stderr);

  return result.status ?? 1;
}

function main(argv) {
  const root = repositoryRoot();
  const target = argv[0];

  if (target === undefined || target === "--help" || target === "-h") {
    process.stderr.write(
      "Usage: pnpm jpk:validate <path-to-JPK_EWP_4.xml>\n       pnpm check:jpk-xsd\n",
    );

    return 1;
  }

  if (target === "--self-test") {
    return validateXml(root, undefined, SAMPLE_XML);
  }

  const fullPath = resolve(target);

  if (!existsSync(fullPath)) {
    process.stderr.write(`jpk:validate: file not found: ${fullPath}\n`);

    return 1;
  }

  return validateXml(root, fullPath, undefined);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
