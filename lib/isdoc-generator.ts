import { formatInvoiceVariableSymbol, toCzechIban } from "@/lib/czech-iban";

export type IsdocInvoiceInput = {
  id: string;
  invoiceNumber: string;
  issueDate: string;
  taxPointDate?: string | null;
  dueDate: string;
  paymentMethod?: string | null;
  subtotal: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  isVatPayer: boolean;
  notes: string | null;
  supplier: {
    name: string;
    address: string | null;
    ico: string | null;
    dic: string | null;
    registryNote?: string | null;
    bankAccount: string | null;
    email: string | null;
    phone: string | null;
  };
  customer: {
    name: string;
    address: string | null;
    ico: string | null;
    dic: string | null;
    email: string | null;
    phone: string | null;
  };
  items: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
  }>;
};

function escapeXml(value: string | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatIsoDate(value: string): string {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return new Date().toISOString().slice(0, 10);
  return parsed.toISOString().slice(0, 10);
}

function roundNum(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function round2(n: number): string {
  return roundNum(n).toFixed(2);
}

function parseBankAccount(raw: string | null | undefined): {
  accountId: string;
  bankCode: string;
  iban: string | null;
} {
  const cleaned = String(raw ?? "").trim();
  const iban = toCzechIban(cleaned);
  const slashIdx = cleaned.indexOf("/");
  if (slashIdx > 0) {
    return {
      accountId: cleaned.slice(0, slashIdx).replace(/\s+/g, ""),
      bankCode: cleaned.slice(slashIdx + 1).replace(/\D/g, "").slice(0, 4),
      iban,
    };
  }
  // If IBAN-only CZ account, extract domestic accountId and bankCode for Pohoda/Money S3 compatibility
  if (iban && /^CZ\d{22}$/.test(iban)) {
    const bankCode = iban.slice(4, 8);
    const prefix = iban.slice(8, 14).replace(/^0+/, "");
    const number = iban.slice(14, 24).replace(/^0+/, "");
    return {
      accountId: prefix ? `${prefix}-${number}` : number,
      bankCode,
      iban,
    };
  }
  return {
    accountId: "",
    bankCode: "",
    iban,
  };
}

function resolvePaymentMeansCode(method: string | null | undefined): string {
  if (method === "cash") return "10";
  if (method === "card") return "48";
  return "42"; // bank transfer
}

function splitAddress(address: string | null | undefined): {
  street: string;
  city: string;
  zip: string;
} {
  const raw = String(address ?? "").trim();
  if (!raw) return { street: "-", city: "-", zip: "00000" };
  const zipMatch = raw.match(/\b(\d{3}\s?\d{2})\b/);
  const zip = zipMatch ? zipMatch[1].replace(/\s+/g, "") : "00000";
  const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
  const street = parts[0] ?? raw;
  const city = (parts[1] ?? raw).replace(/\b\d{3}\s?\d{2}\b/, "").trim() || "-";
  return { street, city, zip };
}

export function generateIsdocXml(input: IsdocInvoiceInput): string {
  const effectiveTaxRate = input.isVatPayer ? input.taxRate : 0;
  const issueDate = formatIsoDate(input.issueDate);
  const taxPointDate = formatIsoDate(input.taxPointDate || input.issueDate);
  const dueDate = formatIsoDate(input.dueDate);
  const vs = formatInvoiceVariableSymbol(input.invoiceNumber);
  const paymentMeansCode = resolvePaymentMeansCode(input.paymentMethod);
  const supplierAddr = splitAddress(input.supplier.address);
  const customerAddr = splitAddress(input.customer.address);
  const bank = parseBankAccount(input.supplier.bankAccount);

  // Compute per-line amounts consistently so sum of lines matches TaxTotal/LegalMonetaryTotal
  let sumNet = 0;
  let sumTax = 0;
  const lineEntries = input.items.map((item, idx) => {
    const lineNet = roundNum(Number(item.totalPrice));
    const lineTax = input.isVatPayer ? roundNum((lineNet * effectiveTaxRate) / 100) : 0;
    const lineGross = roundNum(lineNet + lineTax);
    const unitGross = input.isVatPayer
      ? roundNum(Number(item.unitPrice) * (1 + effectiveTaxRate / 100))
      : roundNum(Number(item.unitPrice));
    sumNet = roundNum(sumNet + lineNet);
    sumTax = roundNum(sumTax + lineTax);

    return { idx, item, lineNet, lineTax, lineGross, unitGross };
  });

  const effectiveSubtotal = lineEntries.length > 0 ? sumNet : roundNum(input.subtotal);
  const effectiveTaxAmount = input.isVatPayer
    ? lineEntries.length > 0
      ? sumTax
      : roundNum(input.taxAmount)
    : 0;
  const effectiveTotal = roundNum(effectiveSubtotal + effectiveTaxAmount);

  const linesXml = lineEntries
    .map(
      ({ idx, item, lineNet, lineTax, lineGross, unitGross }) => `    <InvoiceLine>
      <ID>${idx + 1}</ID>
      <InvoicedQuantity unitCode="ks">${Number(item.quantity).toFixed(2)}</InvoicedQuantity>
      <LineExtensionAmount>${round2(lineNet)}</LineExtensionAmount>
      <LineExtensionAmountTaxInclusive>${round2(lineGross)}</LineExtensionAmountTaxInclusive>
      <LineExtensionTaxAmount>${round2(lineTax)}</LineExtensionTaxAmount>
      <UnitPrice>${round2(Number(item.unitPrice))}</UnitPrice>
      <UnitPriceTaxInclusive>${round2(unitGross)}</UnitPriceTaxInclusive>
      <ClassifiedTaxCategory>
        <Percent>${effectiveTaxRate.toFixed(0)}</Percent>
        <VATCalculationMethod>0</VATCalculationMethod>
        <VATApplicable>${input.isVatPayer ? "true" : "false"}</VATApplicable>
      </ClassifiedTaxCategory>
      <Item>
        <Description>${escapeXml(item.description)}</Description>
      </Item>
    </InvoiceLine>`
    )
    .join("\n");

  const customerPartyIdXml = input.customer.ico?.trim()
    ? `      <PartyIdentification>
        <ID>${escapeXml(input.customer.ico.trim())}</ID>
      </PartyIdentification>`
    : "";

  const paymentDetailsXml =
    paymentMeansCode === "42"
      ? `      <Details>
        <PaymentDueDate>${dueDate}</PaymentDueDate>
        ${bank.accountId ? `<ID>${escapeXml(bank.accountId)}</ID>` : ""}
        ${bank.bankCode ? `<BankCode>${escapeXml(bank.bankCode)}</BankCode>` : ""}
        <Name />
        ${bank.iban ? `<IBAN>${escapeXml(bank.iban)}</IBAN>` : ""}
        <BIC />
        <VariableSymbol>${escapeXml(vs)}</VariableSymbol>
        <ConstantSymbol>0308</ConstantSymbol>
      </Details>`
      : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="http://isdoc.cz/namespace/2013" version="6.0.1">
  <DocumentType>1</DocumentType>
  <ID>${escapeXml(input.invoiceNumber)}</ID>
  <UUID>${escapeXml(input.id)}</UUID>
  <IssueDate>${issueDate}</IssueDate>
  ${input.isVatPayer ? `<TaxPointDate>${taxPointDate}</TaxPointDate>` : ""}
  <VATApplicable>${input.isVatPayer ? "true" : "false"}</VATApplicable>
  <ElectronicPossibilityAgreementReference />
  ${input.notes ? `<Note>${escapeXml(input.notes)}</Note>` : ""}
  <LocalCurrencyCode>CZK</LocalCurrencyCode>
  <CurrRate>1</CurrRate>
  <RefCurrRate>1</RefCurrRate>
  <AccountingSupplierParty>
    <Party>
      <PartyIdentification>
        <ID>${escapeXml(input.supplier.ico || "00000000")}</ID>
      </PartyIdentification>
      <PartyName>
        <Name>${escapeXml(input.supplier.name)}</Name>
      </PartyName>
      <PostalAddress>
        <StreetName>${escapeXml(supplierAddr.street)}</StreetName>
        <BuildingNumber />
        <CityName>${escapeXml(supplierAddr.city)}</CityName>
        <PostalZone>${escapeXml(supplierAddr.zip)}</PostalZone>
        <Country>
          <IdentificationCode>CZ</IdentificationCode>
          <Name>Česká republika</Name>
        </Country>
      </PostalAddress>
      ${
        input.supplier.dic
          ? `<PartyTaxScheme>
        <CompanyID>${escapeXml(input.supplier.dic)}</CompanyID>
        <TaxScheme>VAT</TaxScheme>
      </PartyTaxScheme>`
          : ""
      }
      ${
        input.supplier.registryNote?.trim()
          ? `<RegisterIdentification>
        <Preformatted>${escapeXml(input.supplier.registryNote.trim())}</Preformatted>
      </RegisterIdentification>`
          : ""
      }
      <Contact>
        ${input.supplier.phone ? `<Telephone>${escapeXml(input.supplier.phone)}</Telephone>` : ""}
        ${input.supplier.email ? `<ElectronicMail>${escapeXml(input.supplier.email)}</ElectronicMail>` : ""}
      </Contact>
    </Party>
  </AccountingSupplierParty>
  <AccountingCustomerParty>
    <Party>
${customerPartyIdXml}
      <PartyName>
        <Name>${escapeXml(input.customer.name)}</Name>
      </PartyName>
      <PostalAddress>
        <StreetName>${escapeXml(customerAddr.street)}</StreetName>
        <BuildingNumber />
        <CityName>${escapeXml(customerAddr.city)}</CityName>
        <PostalZone>${escapeXml(customerAddr.zip)}</PostalZone>
        <Country>
          <IdentificationCode>CZ</IdentificationCode>
          <Name>Česká republika</Name>
        </Country>
      </PostalAddress>
      ${
        input.customer.dic
          ? `<PartyTaxScheme>
        <CompanyID>${escapeXml(input.customer.dic)}</CompanyID>
        <TaxScheme>VAT</TaxScheme>
      </PartyTaxScheme>`
          : ""
      }
      <Contact>
        ${input.customer.phone ? `<Telephone>${escapeXml(input.customer.phone)}</Telephone>` : ""}
        ${input.customer.email ? `<ElectronicMail>${escapeXml(input.customer.email)}</ElectronicMail>` : ""}
      </Contact>
    </Party>
  </AccountingCustomerParty>
  <InvoiceLines>
${linesXml}
  </InvoiceLines>
  <TaxTotal>
    <TaxSubTotal>
      <TaxableAmount>${round2(effectiveSubtotal)}</TaxableAmount>
      <TaxAmount>${round2(effectiveTaxAmount)}</TaxAmount>
      <TaxInclusiveAmount>${round2(effectiveTotal)}</TaxInclusiveAmount>
      <AlreadyClaimedTaxableAmount>0.00</AlreadyClaimedTaxableAmount>
      <AlreadyClaimedTaxAmount>0.00</AlreadyClaimedTaxAmount>
      <AlreadyClaimedTaxInclusiveAmount>0.00</AlreadyClaimedTaxInclusiveAmount>
      <DifferenceTaxableAmount>${round2(effectiveSubtotal)}</DifferenceTaxableAmount>
      <DifferenceTaxAmount>${round2(effectiveTaxAmount)}</DifferenceTaxAmount>
      <DifferenceTaxInclusiveAmount>${round2(effectiveTotal)}</DifferenceTaxInclusiveAmount>
      <TaxCategory>
        <Percent>${effectiveTaxRate.toFixed(0)}</Percent>
        <VATApplicable>${input.isVatPayer ? "true" : "false"}</VATApplicable>
      </TaxCategory>
    </TaxSubTotal>
    <TaxAmount>${round2(effectiveTaxAmount)}</TaxAmount>
  </TaxTotal>
  <LegalMonetaryTotal>
    <TaxExclusiveAmount>${round2(effectiveSubtotal)}</TaxExclusiveAmount>
    <TaxInclusiveAmount>${round2(effectiveTotal)}</TaxInclusiveAmount>
    <AlreadyClaimedTaxExclusiveAmount>0.00</AlreadyClaimedTaxExclusiveAmount>
    <AlreadyClaimedTaxInclusiveAmount>0.00</AlreadyClaimedTaxInclusiveAmount>
    <DifferenceTaxExclusiveAmount>${round2(effectiveSubtotal)}</DifferenceTaxExclusiveAmount>
    <DifferenceTaxInclusiveAmount>${round2(effectiveTotal)}</DifferenceTaxInclusiveAmount>
    <PayableRoundingAmount>0.00</PayableRoundingAmount>
    <PaidDepositsAmount>0.00</PaidDepositsAmount>
    <PayableAmount>${round2(effectiveTotal)}</PayableAmount>
  </LegalMonetaryTotal>
  <PaymentMeans>
    <Payment>
      <PaidAmount>${round2(effectiveTotal)}</PaidAmount>
      <PaymentMeansCode>${paymentMeansCode}</PaymentMeansCode>
${paymentDetailsXml}
    </Payment>
  </PaymentMeans>
</Invoice>
`;
}
