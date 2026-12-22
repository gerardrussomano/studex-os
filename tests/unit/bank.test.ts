import { describe, expect, it } from "vitest";
import { detectFormat, parseBankFile, parseStatementDate } from "@/lib/bank/formats";

const ING = `"Datum";"Naam / Omschrijving";"Rekening";"Tegenrekening";"Code";"Af Bij";"Bedrag (EUR)";"Mutatiesoort";"Mededelingen";"Saldo na mutatie";"Tag"
"20270115";"Bakkerij De Vuurtoren";"NL20INGB0001234567";"NL91ABNA0417164300";"OV";"Bij";"1.210,00";"Overschrijving";"Naam: Bakkerij Omschrijving: FARO-2027-0001";"5.210,00";""
"20270116";"NS GROEP";"NL20INGB0001234567";"";"BA";"Af";"12,40";"Betaalautomaat";"Pasvolgnr: 001";"5.197,60";""`;
const RABO = `"IBAN/BBAN","Munt","BIC","Volgnr","Datum","Rentedatum","Bedrag","Saldo na trn","Tegenrekening IBAN/BBAN","Naam tegenpartij","Naam uiteindelijke partij","Naam initiërende partij","BIC tegenpartij","Code","Batch ID","Transactiereferentie","Machtigingskenmerk","Incassant ID","Betalingskenmerk","Omschrijving-1","Omschrijving-2","Omschrijving-3"
"NL39RABO0300065264","EUR","RABONL2U","000000000000007391","2027-01-15","2027-01-15","-42,35","+958,75","NL91ABNA0417164300","TransIP B.V.","","","ABNANL2A","ei","","TR123","","","","Factuur 2027","0001"," "`;
const ABN_TXT = `417164300\tEUR\t20270115\t1000,00\t958,75\t20270115\t-41,25\t/TRTP/SEPA OVERBOEKING/IBAN/NL39RABO0300065264/BIC/RABONL2U/NAME/Kantoor BV/REMI/Factuur 12/EREF/NOTPROVIDED`;
const BUNQ = `"Date","Interest Date","Amount","Account","Counterparty","Name","Description"
"2027-01-15","2027-01-15","-9.99","NL12BUNQ2025123456","NL91ABNA0417164300","Adobe","Creative Cloud"`;
const REVOLUT = `Date started (UTC),Date completed (UTC),ID,Type,State,Description,Reference,Payer,Card number,Orig currency,Orig amount,Payment currency,Amount,Total amount,Exchange rate,Fee,Fee currency,Balance,Account,Beneficiary IBAN
2027-01-14,2027-01-15,abc-1,CARD_PAYMENT,COMPLETED,Vercel Inc.,,,,USD,-20.00,EUR,-18.40,-18.58,0.92,0.18,EUR,100.00,EUR Main,
2027-01-14,,abc-2,CARD_PAYMENT,PENDING,Pending shop,,,,EUR,-5.00,EUR,-5.00,-5.00,,0,EUR,,EUR Main,
2027-01-16,2027-01-16,abc-3,TRANSFER,COMPLETED,USD move,,,,USD,-5.00,USD,-5.00,-5.00,,0,USD,,USD,`;

describe("bank statement formats", () => {
  it("recognises each bank by its columns", () => {
    expect([ING, RABO, ABN_TXT, BUNQ, REVOLUT, "a,b\n1,2"].map(detectFormat)).toEqual([
      "ing",
      "rabobank",
      "abn_amro",
      "bunq",
      "revolut",
      null,
    ]);
  });
  it("ING: sign from Af/Bij, Dutch amounts, compact dates", () => {
    const r = parseBankFile(ING, "ing");
    expect(r.errors).toEqual([]);
    expect(r.accounts).toEqual(["NL20INGB0001234567"]);
    expect(r.rows[0]).toMatchObject({
      date: "2027-01-15",
      amountCents: 121_000,
      name: "Bakkerij De Vuurtoren",
      iban: "NL91ABNA0417164300",
    });
    expect(r.rows[0].description).toContain("FARO-2027-0001");
    expect(r.rows[1]).toMatchObject({ amountCents: -1240, iban: null });
  });
  it("Rabobank: joins the description columns", () => {
    expect(parseBankFile(RABO, "rabobank").rows[0]).toMatchObject({
      amountCents: -4235,
      name: "TransIP B.V.",
      description: "Factuur 2027 0001",
      reference: "TR123",
    });
  });
  it("ABN AMRO: tab file without a header, SEPA text", () => {
    expect(parseBankFile(ABN_TXT, "abn_amro").rows[0]).toMatchObject({
      date: "2027-01-15",
      amountCents: -4125,
      name: "Kantoor BV",
      iban: "NL39RABO0300065264",
      description: "Factuur 12",
    });
  });
  it("bunq: decimal points", () => {
    expect(parseBankFile(BUNQ, "bunq").rows[0]).toMatchObject({ amountCents: -999, name: "Adobe" });
  });
  it("Revolut: only completed payments, fee included, other currencies reported", () => {
    const r = parseBankFile(REVOLUT, "revolut");
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({
      date: "2027-01-15",
      amountCents: -1858,
      name: "Vercel Inc.",
    });
    expect(r.errors).toEqual([{ line: 4, message: "bank.errors.currency" }]);
  });
  it("any other bank through a column mapping", () => {
    const csv = `Fecha;Concepto;Debe;Haber\n15/01/2027;Luz;30,50;\n16/01/2027;Cliente;;100,00\nx;Mal;1;`;
    const r = parseBankFile(csv, "generic", {
      date: "Fecha",
      name: "Concepto",
      debit: "Debe",
      credit: "Haber",
    });
    expect(r.rows.map((x) => x.amountCents)).toEqual([-3050, 10_000]);
    expect(r.errors).toEqual([{ line: 4, message: "validation.date" }]);
  });
  it("reads an unsigned amount with a debit/credit column", () => {
    const csv =
      "Date,Amount,Side,Text\n2027-01-15,30.50,D,Luz\n2027-01-16,100,Credit,Eva\n2027-01-17,1,?,X";
    const r = parseBankFile(csv, "generic", { date: "Date", amount: "Amount", direction: "Side" });
    expect(r.rows.map((x) => x.amountCents)).toEqual([-3050, 10_000]);
    expect(r.errors).toEqual([{ line: 4, message: "bank.errors.direction" }]);
  });
  it("recognises a row again after the column mapping changed", () => {
    const csv = "Fecha,Importe,Texto\n15/01/2027,-3,Luz";
    const map = { date: "Fecha", amount: "Importe" };
    expect(parseBankFile(csv, "generic", map).rows[0].hash).toBe(
      parseBankFile(csv, "generic", { ...map, description: "Texto" }).rows[0].hash,
    );
  });
  it("reads the account of an English ING file", () => {
    const csv = `"Date","Name / Description","Account","Counterparty","Code","Debit/credit","Amount (EUR)","Transaction type","Notifications"
"20270115","Eva","NL20INGB0001234567","","OV","Credit","10,00","Transfer","x"`;
    expect(parseBankFile(csv, "ing").accounts).toEqual(["NL20INGB0001234567"]);
  });
  it("gives identical rows different hashes, and the same file the same ones", () => {
    const twice = `${BUNQ}\n${BUNQ.split("\n")[1]}`;
    const a = parseBankFile(twice, "bunq").rows.map((r) => r.hash);
    expect(new Set(a).size).toBe(2);
    expect(parseBankFile(BUNQ, "bunq").rows[0].hash).toBe(a[0]);
  });
  it("reads the usual date styles", () => {
    for (const d of ["20270115", "2027-01-15", "15-01-2027", "15/1/2027", "2027-01-15 10:22:01"])
      expect(parseStatementDate(d)).toBe("2027-01-15");
    expect(parseStatementDate("31-02-2027")).toBeNull();
  });
});
