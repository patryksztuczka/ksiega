/// <reference types="vite-plus/client" />
import { assert, describe, it } from "@effect/vitest";
import { EU_VAT_PREFIXES, EuVatNumber } from "@ksiega/domain/accounting/buyer";
import { Schema } from "effect";

import FA3_SCHEMA from "../../../../tools/fa-xsd/Schemat_FA_3_v1-0E.xsd?raw";

const KOD_UE_TYPE = "TKodyKrajowUE";

const enumerationOf = (typeName: string): ReadonlyArray<string> => {
  const definition =
    new RegExp(`<xsd:simpleType name="${typeName}">[\\s\\S]*?</xsd:simpleType>`, "u").exec(
      FA3_SCHEMA,
    )?.[0] ?? "";

  return [...definition.matchAll(/<xsd:enumeration value="([^"]+)"/gu)].map(
    ([, value = ""]) => value,
  );
};

const isEuVatNumber = Schema.is(EuVatNumber);

describe("EuVatNumber", () => {
  it("refuses a prefix FA(3) does not list for the buyer's KodUE", () => {
    assert.isFalse(isEuVatNumber("CH123456789"));
    assert.isFalse(isEuVatNumber("GB123456789"));
    assert.isFalse(isEuVatNumber("GR123456789"));
  });

  it("takes the prefix of a member state, EL for Greece and XI for Northern Ireland", () => {
    assert.isTrue(isEuVatNumber("DE123456789"));
    assert.isTrue(isEuVatNumber("EL123456789"));
    assert.isTrue(isEuVatNumber("XI123456789"));
    assert.isTrue(isEuVatNumber("IE1234567WA"));
  });

  it("knows exactly the prefixes the vendored FA(3) schema lists for KodUE", () => {
    assert.include(FA3_SCHEMA, `<xsd:element name="KodUE" type="tns:${KOD_UE_TYPE}">`);
    assert.deepStrictEqual([...EU_VAT_PREFIXES].sort(), [...enumerationOf(KOD_UE_TYPE)].sort());
    assert.strictEqual(EU_VAT_PREFIXES.length, 28);
  });
});
