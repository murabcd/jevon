import { describe, expect, test } from "bun:test"
import { parseUsdRubRate } from "../server/fx"

describe("Bank of Russia USD/RUB feed", () => {
  test("reads the dated USD quote and its nominal", () => {
    const xml =
      '<ValCurs Date="26.09.2026"><Valute><CharCode>EUR</CharCode><Nominal>1</Nominal><Value>99,1234</Value></Valute><Valute><CharCode>USD</CharCode><Nominal>10</Nominal><Value>843,4140</Value></Valute></ValCurs>'
    expect(parseUsdRubRate(xml)).toEqual({ rate: 84.3414, date: "2026-09-26" })
  })

  test("rejects feeds without a usable USD quote", () => {
    expect(() => parseUsdRubRate('<ValCurs Date="26.09.2026" />')).toThrow(
      /USD\/RUB rate/
    )
  })
})
