import {
  Document,
  Font,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import path from "node:path";
import React from "react";
import { formatIbanReadable } from "@/lib/czech-iban";

type InvoicePdfItem = {
  id: string;
  description: string;
  quantity: number;
  unit_price: number;
  total_price: number;
};

type InvoicePdfIssuer = {
  name: string;
  address: string;
  ico: string;
  dic?: string | null;
  registryNote?: string | null;
  phone?: string | null;
  email?: string | null;
  bankAccount?: string | null;
  iban?: string | null;
};

type InvoicePdfCustomer = {
  name: string;
  address?: string | null;
  ico?: string | null;
  dic?: string | null;
};

type InvoicePdfVehicleRef = {
  orderNumber?: string | null;
  licensePlate?: string | null;
  vehicleLabel?: string | null;
  mileage?: number | null;
};

type InvoicePdfData = {
  invoiceNumber: string;
  issueDate: string;
  taxPointDate?: string | null;
  dueDate: string;
  paymentMethod: string;
  variableSymbol: string;
  subtotal: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  notes: string | null;
  issuer: InvoicePdfIssuer;
  customer: InvoicePdfCustomer;
  vehicleRef?: InvoicePdfVehicleRef | null;
  items: InvoicePdfItem[];
  isVatPayer: boolean;
  footerText?: string | null;
  logoDataUrl?: string | null;
  qrCodeDataUrl: string | null;
};

Font.register({
  family: "NotoSans",
  fonts: [
    {
      src: path.join(process.cwd(), "assets/fonts/NotoSans-Regular.ttf"),
      fontWeight: "normal",
    },
    {
      src: path.join(process.cwd(), "assets/fonts/NotoSans-Bold.ttf"),
      fontWeight: "bold",
    },
  ],
});

const BRAND = "#3451D1";
const BRAND_DARK = "#243B9F";
const BRAND_TINT = "#EEF2FF";
const SLATE_900 = "#0F172A";
const SLATE_700 = "#334155";
const SLATE_500 = "#64748B";
const SLATE_200 = "#E2E8F0";
const SLATE_100 = "#F1F5F9";
const SLATE_50 = "#F8FAFC";

const styles = StyleSheet.create({
  page: {
    paddingTop: 0,
    paddingBottom: 38,
    paddingHorizontal: 34,
    fontSize: 9.2,
    color: SLATE_900,
    lineHeight: 1.42,
    fontFamily: "NotoSans",
    backgroundColor: "#FFFFFF",
  },
  topAccentBar: {
    height: 5,
    backgroundColor: BRAND,
    marginHorizontal: -34,
    marginBottom: 22,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: SLATE_200,
  },
  headerLeft: {
    width: "54%",
    paddingRight: 12,
  },
  brandIdentityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  monogramBox: {
    width: 34,
    height: 34,
    borderRadius: 7,
    backgroundColor: BRAND,
    alignItems: "center",
    justifyContent: "center",
  },
  monogramText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: 700,
    letterSpacing: 0.5,
  },
  issuerBrandName: {
    fontSize: 15,
    fontWeight: 700,
    color: SLATE_900,
    lineHeight: 1.2,
  },
  issuerSubline: {
    marginTop: 2,
    fontSize: 8.3,
    color: SLATE_500,
  },
  headerRight: {
    width: "46%",
    alignItems: "flex-end",
  },
  docTypeLabel: {
    fontSize: 8,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: 1.4,
    color: BRAND,
  },
  invoiceNumberMain: {
    marginTop: 3,
    fontSize: 18,
    fontWeight: 700,
    color: SLATE_900,
    letterSpacing: 0.3,
  },
  vatPill: {
    marginTop: 6,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 4,
    backgroundColor: SLATE_100,
  },
  vatPillText: {
    fontSize: 7.5,
    fontWeight: 700,
    color: SLATE_700,
  },
  partiesGrid: {
    marginTop: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 14,
  },
  partyCard: {
    width: "48.8%",
    backgroundColor: SLATE_50,
    borderWidth: 1,
    borderColor: SLATE_200,
    borderRadius: 6,
    padding: 11,
  },
  partyLabel: {
    fontSize: 7.5,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: BRAND,
    marginBottom: 4,
  },
  partyName: {
    fontSize: 10.5,
    fontWeight: 700,
    color: SLATE_900,
    marginBottom: 2,
  },
  partyLine: {
    fontSize: 8.6,
    color: SLATE_700,
    marginBottom: 1.5,
  },
  partyMetaRow: {
    marginTop: 5,
    paddingTop: 5,
    borderTopWidth: 1,
    borderTopColor: SLATE_200,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  partyMetaText: {
    fontSize: 8.2,
    color: SLATE_700,
  },
  partyMetaKey: {
    color: SLATE_500,
  },
  vehicleStrip: {
    marginTop: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 14,
    backgroundColor: BRAND_TINT,
    borderRadius: 5,
    paddingVertical: 6,
    paddingHorizontal: 11,
  },
  vehicleStripItem: {
    fontSize: 8.3,
    color: SLATE_700,
  },
  vehicleStripStrong: {
    fontWeight: 700,
    color: BRAND_DARK,
  },
  metaStrip: {
    marginTop: 12,
    flexDirection: "row",
    borderWidth: 1,
    borderColor: SLATE_200,
    borderRadius: 6,
    overflow: "hidden",
  },
  metaCell: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 9,
    borderRightWidth: 1,
    borderRightColor: SLATE_200,
  },
  metaCellLast: {
    borderRightWidth: 0,
  },
  metaCellLabel: {
    fontSize: 7.2,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    color: SLATE_500,
    marginBottom: 2,
  },
  metaCellValue: {
    fontSize: 9.2,
    fontWeight: 700,
    color: SLATE_900,
  },
  metaCellValueAccent: {
    color: BRAND_DARK,
  },
  itemsSection: {
    marginTop: 16,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: SLATE_100,
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
    borderBottomWidth: 1,
    borderBottomColor: SLATE_200,
    paddingVertical: 6.5,
    paddingHorizontal: 8,
    fontSize: 7.8,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    color: SLATE_700,
  },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 6.5,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: SLATE_100,
    alignItems: "center",
  },
  tableRowAlt: {
    backgroundColor: SLATE_50,
  },
  colDescVat: { width: "43%", paddingRight: 8 },
  colQtyVat: { width: "11%", textAlign: "right", paddingRight: 8 },
  colUnitVat: { width: "17%", textAlign: "right", paddingRight: 8 },
  colRateVat: { width: "9%", textAlign: "right", paddingRight: 8 },
  colTotalVat: { width: "20%", textAlign: "right", fontWeight: 700 },

  colDescNoVat: { width: "54%", paddingRight: 8 },
  colQtyNoVat: { width: "12%", textAlign: "right", paddingRight: 8 },
  colUnitNoVat: { width: "16%", textAlign: "right", paddingRight: 8 },
  colTotalNoVat: { width: "18%", textAlign: "right", fontWeight: 700 },

  bottomGrid: {
    marginTop: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 14,
  },
  paymentCard: {
    width: "54%",
    borderWidth: 1,
    borderColor: SLATE_200,
    borderRadius: 6,
    padding: 11,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  paymentDetails: {
    flex: 1,
  },
  paymentTitle: {
    fontSize: 7.6,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: 0.9,
    color: BRAND,
    marginBottom: 5,
  },
  paymentLine: {
    fontSize: 8.4,
    color: SLATE_700,
    marginBottom: 2,
  },
  paymentStrong: {
    fontWeight: 700,
    color: SLATE_900,
  },
  qrWrap: {
    alignItems: "center",
    padding: 4,
    borderWidth: 1,
    borderColor: SLATE_200,
    borderRadius: 5,
    backgroundColor: "#FFFFFF",
  },
  qrImage: {
    width: 78,
    height: 78,
  },
  qrCaption: {
    marginTop: 3,
    fontSize: 6.8,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    color: BRAND_DARK,
  },
  totalsCard: {
    width: "43%",
    borderWidth: 1,
    borderColor: SLATE_200,
    borderRadius: 6,
    overflow: "hidden",
  },
  totalsBody: {
    padding: 10,
    backgroundColor: "#FFFFFF",
  },
  totalsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 4,
    fontSize: 8.8,
  },
  totalsLabel: {
    color: SLATE_500,
  },
  totalsValue: {
    color: SLATE_900,
    fontWeight: 700,
  },
  grandTotalBar: {
    backgroundColor: BRAND,
    paddingVertical: 10,
    paddingHorizontal: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  grandTotalLabel: {
    fontSize: 8.5,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    color: "#DCE4FF",
  },
  grandTotalValue: {
    fontSize: 15,
    fontWeight: 700,
    color: "#FFFFFF",
  },
  notesBox: {
    marginTop: 14,
    padding: 10,
    backgroundColor: SLATE_50,
    borderLeftWidth: 3,
    borderLeftColor: BRAND,
    borderRadius: 3,
  },
  notesTitle: {
    fontSize: 7.5,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    color: BRAND,
    marginBottom: 2,
  },
  notesText: {
    fontSize: 8.6,
    color: SLATE_700,
  },
  footer: {
    position: "absolute",
    bottom: 16,
    left: 34,
    right: 34,
    borderTopWidth: 1,
    borderTopColor: SLATE_200,
    paddingTop: 7,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    fontSize: 7.6,
    color: SLATE_500,
  },
});

const currencyFormatter = new Intl.NumberFormat("cs-CZ", {
  style: "currency",
  currency: "CZK",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFormatter = new Intl.NumberFormat("cs-CZ", {
  maximumFractionDigits: 2,
});

function dateCz(value: string | null | undefined) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("cs-CZ", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

function paymentMethodLabel(method: string) {
  if (method === "cash") return "Hotově";
  if (method === "card") return "Platební kartou";
  if (method === "transfer") return "Bankovním převodem";
  return method || "Bankovním převodem";
}

function getMonogram(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((p) => /[a-zA-Z0-9áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]/.test(p));
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || "AS";
}

export type { InvoicePdfData, InvoicePdfItem, InvoicePdfVehicleRef };

export function InvoicePdfDocument({ data }: { data: InvoicePdfData }) {
  const effectiveTaxRate = data.isVatPayer ? data.taxRate : 0;
  const effectiveTaxAmount = data.isVatPayer ? data.taxAmount : 0;
  const effectiveTotal = data.isVatPayer ? data.total : data.subtotal;
  const showVehicleStrip = Boolean(
    data.vehicleRef?.orderNumber || data.vehicleRef?.licensePlate || data.vehicleRef?.vehicleLabel
  );
  const formattedIban = formatIbanReadable(data.issuer.iban);

  return (
    <Document title={`Faktura ${data.invoiceNumber}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.topAccentBar} />

        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            {data.logoDataUrl ? (
              <View>
                {/* eslint-disable-next-line jsx-a11y/alt-text */}
                <Image
                  src={data.logoDataUrl}
                  style={{ maxWidth: 155, maxHeight: 44, objectFit: "contain" }}
                />
                <Text style={styles.issuerSubline}>{data.issuer.name}</Text>
              </View>
            ) : (
              <View style={styles.brandIdentityRow}>
                <View style={styles.monogramBox}>
                  <Text style={styles.monogramText}>{getMonogram(data.issuer.name)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.issuerBrandName}>{data.issuer.name}</Text>
                  {data.issuer.registryNote ? (
              <Text style={[styles.partyLine, { marginTop: 3, fontSize: 7.6, color: SLATE_500 }]}>
                {data.issuer.registryNote}
              </Text>
            ) : null}
            {data.issuer.phone || data.issuer.email ? (
                    <Text style={styles.issuerSubline}>
                      {[data.issuer.phone, data.issuer.email].filter(Boolean).join("  ·  ")}
                    </Text>
                  ) : null}
                </View>
              </View>
            )}
          </View>

          <View style={styles.headerRight}>
            <Text style={styles.docTypeLabel}>
              {data.isVatPayer ? "Faktura — daňový doklad" : "Faktura"}
            </Text>
            <Text style={styles.invoiceNumberMain}>{data.invoiceNumber}</Text>
            <View style={styles.vatPill}>
              <Text style={styles.vatPillText}>
                {data.isVatPayer ? "Plátce DPH" : "Neplátce DPH"}
              </Text>
            </View>
          </View>
        </View>

        {/* Supplier & Customer Cards */}
        <View style={styles.partiesGrid}>
          <View style={styles.partyCard}>
            <Text style={styles.partyLabel}>Dodavatel</Text>
            <Text style={styles.partyName}>{data.issuer.name}</Text>
            {data.issuer.address ? <Text style={styles.partyLine}>{data.issuer.address}</Text> : null}
            <View style={styles.partyMetaRow}>
              {data.issuer.ico ? (
                <Text style={styles.partyMetaText}>
                  <Text style={styles.partyMetaKey}>IČO: </Text>
                  {data.issuer.ico}
                </Text>
              ) : null}
              {data.isVatPayer && data.issuer.dic ? (
                <Text style={styles.partyMetaText}>
                  <Text style={styles.partyMetaKey}>DIČ: </Text>
                  {data.issuer.dic}
                </Text>
              ) : null}
            </View>
            {data.issuer.registryNote ? (
              <Text style={[styles.partyLine, { marginTop: 3, fontSize: 7.6, color: SLATE_500 }]}>
                {data.issuer.registryNote}
              </Text>
            ) : null}
            {data.issuer.phone || data.issuer.email ? (
              <Text style={[styles.partyLine, { marginTop: 4, color: SLATE_500 }]}>
                {[data.issuer.phone, data.issuer.email].filter(Boolean).join(" · ")}
              </Text>
            ) : null}
          </View>

          <View style={styles.partyCard}>
            <Text style={styles.partyLabel}>Odběratel</Text>
            <Text style={styles.partyName}>{data.customer.name}</Text>
            {data.customer.address ? (
              <Text style={styles.partyLine}>{data.customer.address}</Text>
            ) : (
              <Text style={[styles.partyLine, { color: SLATE_500 }]}>Adresa neuvedena</Text>
            )}
            {data.customer.ico || data.customer.dic ? (
              <View style={styles.partyMetaRow}>
                {data.customer.ico ? (
                  <Text style={styles.partyMetaText}>
                    <Text style={styles.partyMetaKey}>IČO: </Text>
                    {data.customer.ico}
                  </Text>
                ) : null}
                {data.customer.dic ? (
                  <Text style={styles.partyMetaText}>
                    <Text style={styles.partyMetaKey}>DIČ: </Text>
                    {data.customer.dic}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>

        {/* Optional Automotive Work Order Reference Strip */}
        {showVehicleStrip ? (
          <View style={styles.vehicleStrip}>
            {data.vehicleRef?.orderNumber ? (
              <Text style={styles.vehicleStripItem}>
                Zakázka: <Text style={styles.vehicleStripStrong}>{data.vehicleRef.orderNumber}</Text>
              </Text>
            ) : null}
            {data.vehicleRef?.licensePlate ? (
              <Text style={styles.vehicleStripItem}>
                SPZ: <Text style={styles.vehicleStripStrong}>{data.vehicleRef.licensePlate}</Text>
              </Text>
            ) : null}
            {data.vehicleRef?.vehicleLabel ? (
              <Text style={styles.vehicleStripItem}>
                Vozidlo: <Text style={styles.vehicleStripStrong}>{data.vehicleRef.vehicleLabel}</Text>
              </Text>
            ) : null}
            {data.vehicleRef?.mileage ? (
              <Text style={styles.vehicleStripItem}>
                Stav km:{" "}
                <Text style={styles.vehicleStripStrong}>
                  {numberFormatter.format(data.vehicleRef.mileage)} km
                </Text>
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* Dates & Payment Metadata Strip */}
        <View style={styles.metaStrip}>
          <View style={styles.metaCell}>
            <Text style={styles.metaCellLabel}>Datum vystavení</Text>
            <Text style={styles.metaCellValue}>{dateCz(data.issueDate)}</Text>
          </View>
          {data.isVatPayer ? (
            <View style={styles.metaCell}>
              <Text style={styles.metaCellLabel}>DUZP</Text>
              <Text style={styles.metaCellValue}>{dateCz(data.taxPointDate || data.issueDate)}</Text>
            </View>
          ) : null}
          <View style={styles.metaCell}>
            <Text style={styles.metaCellLabel}>Datum splatnosti</Text>
            <Text style={[styles.metaCellValue, styles.metaCellValueAccent]}>
              {dateCz(data.dueDate)}
            </Text>
          </View>
          <View style={styles.metaCell}>
            <Text style={styles.metaCellLabel}>Forma úhrady</Text>
            <Text style={styles.metaCellValue}>{paymentMethodLabel(data.paymentMethod)}</Text>
          </View>
          <View style={[styles.metaCell, styles.metaCellLast]}>
            <Text style={styles.metaCellLabel}>Variabilní symbol</Text>
            <Text style={[styles.metaCellValue, styles.metaCellValueAccent]}>
              {data.variableSymbol}
            </Text>
          </View>
        </View>

        {/* Line Items Table */}
        <View style={styles.itemsSection}>
          {data.isVatPayer ? (
            <>
              <View style={styles.tableHeader}>
                <Text style={styles.colDescVat}>Popis položky</Text>
                <Text style={styles.colQtyVat}>Počet</Text>
                <Text style={styles.colUnitVat}>J. cena bez DPH</Text>
                <Text style={styles.colRateVat}>DPH</Text>
                <Text style={styles.colTotalVat}>Celkem s DPH</Text>
              </View>
              {data.items.map((item, idx) => {
                const withTax = item.total_price * (1 + effectiveTaxRate / 100);
                return (
                  <View
                    key={item.id}
                    style={[styles.tableRow, idx % 2 === 1 ? styles.tableRowAlt : {}]}
                    wrap={false}
                  >
                    <Text style={styles.colDescVat}>{item.description}</Text>
                    <Text style={styles.colQtyVat}>{numberFormatter.format(item.quantity)}</Text>
                    <Text style={styles.colUnitVat}>{currencyFormatter.format(item.unit_price)}</Text>
                    <Text style={styles.colRateVat}>{effectiveTaxRate.toFixed(0)} %</Text>
                    <Text style={styles.colTotalVat}>{currencyFormatter.format(withTax)}</Text>
                  </View>
                );
              })}
            </>
          ) : (
            <>
              <View style={styles.tableHeader}>
                <Text style={styles.colDescNoVat}>Popis položky</Text>
                <Text style={styles.colQtyNoVat}>Počet</Text>
                <Text style={styles.colUnitNoVat}>Jedn. cena</Text>
                <Text style={styles.colTotalNoVat}>Celkem</Text>
              </View>
              {data.items.map((item, idx) => (
                <View
                  key={item.id}
                  style={[styles.tableRow, idx % 2 === 1 ? styles.tableRowAlt : {}]}
                  wrap={false}
                >
                  <Text style={styles.colDescNoVat}>{item.description}</Text>
                  <Text style={styles.colQtyNoVat}>{numberFormatter.format(item.quantity)}</Text>
                  <Text style={styles.colUnitNoVat}>{currencyFormatter.format(item.unit_price)}</Text>
                  <Text style={styles.colTotalNoVat}>{currencyFormatter.format(item.total_price)}</Text>
                </View>
              ))}
            </>
          )}
        </View>

        {/* Bottom Payment Block + Totals Summary */}
        <View style={styles.bottomGrid} wrap={false}>
          <View style={styles.paymentCard}>
            <View style={styles.paymentDetails}>
              <Text style={styles.paymentTitle}>Platební údaje</Text>
              {data.paymentMethod === "transfer" ? (
                <>
                  {data.issuer.bankAccount ? (
                    <Text style={styles.paymentLine}>
                      Číslo účtu: <Text style={styles.paymentStrong}>{data.issuer.bankAccount}</Text>
                    </Text>
                  ) : (
                    <Text style={[styles.paymentLine, { color: SLATE_500 }]}>
                      Bankovní účet není nastaven
                    </Text>
                  )}
                  {formattedIban ? (
                    <Text style={[styles.paymentLine, { fontSize: 7.8, color: SLATE_500 }]}>
                      IBAN: {formattedIban}
                    </Text>
                  ) : null}
                  <Text style={styles.paymentLine}>
                    Variabilní symbol: <Text style={styles.paymentStrong}>{data.variableSymbol}</Text>
                  </Text>
                  <Text style={styles.paymentLine}>
                    Splatnost: <Text style={styles.paymentStrong}>{dateCz(data.dueDate)}</Text>
                  </Text>
                </>
              ) : (
                <>
                  <Text style={styles.paymentLine}>
                    Způsob úhrady:{" "}
                    <Text style={styles.paymentStrong}>{paymentMethodLabel(data.paymentMethod)}</Text>
                  </Text>
                  <Text style={[styles.paymentLine, { color: SLATE_500 }]}>
                    Doklad není určen k bezhotovostnímu převodu.
                  </Text>
                </>
              )}
            </View>

            {data.paymentMethod === "transfer" && data.qrCodeDataUrl ? (
              <View style={styles.qrWrap}>
                {/* eslint-disable-next-line jsx-a11y/alt-text */}
                <Image src={data.qrCodeDataUrl} style={styles.qrImage} />
                <Text style={styles.qrCaption}>QR Platba</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.totalsCard}>
            <View style={styles.totalsBody}>
              {data.isVatPayer ? (
                <>
                  <View style={styles.totalsRow}>
                    <Text style={styles.totalsLabel}>Základ DPH ({effectiveTaxRate.toFixed(0)} %)</Text>
                    <Text style={styles.totalsValue}>{currencyFormatter.format(data.subtotal)}</Text>
                  </View>
                  <View style={[styles.totalsRow, { marginBottom: 0 }]}>
                    <Text style={styles.totalsLabel}>DPH ({effectiveTaxRate.toFixed(0)} %)</Text>
                    <Text style={styles.totalsValue}>{currencyFormatter.format(effectiveTaxAmount)}</Text>
                  </View>
                </>
              ) : (
                <View style={[styles.totalsRow, { marginBottom: 0 }]}>
                  <Text style={styles.totalsLabel}>Nejsem plátce DPH</Text>
                  <Text style={styles.totalsValue}>{currencyFormatter.format(effectiveTotal)}</Text>
                </View>
              )}
            </View>
            <View style={styles.grandTotalBar}>
              <Text style={styles.grandTotalLabel}>Celkem k úhradě</Text>
              <Text style={styles.grandTotalValue}>{currencyFormatter.format(effectiveTotal)}</Text>
            </View>
          </View>
        </View>

        {/* Notes */}
        {data.notes ? (
          <View style={styles.notesBox} wrap={false}>
            <Text style={styles.notesTitle}>Poznámka</Text>
            <Text style={styles.notesText}>{data.notes}</Text>
          </View>
        ) : null}

        {/* Footer */}
        <View style={styles.footer} fixed>
          <Text>
            {data.footerText ||
              (data.isVatPayer
                ? `${data.issuer.name} · Daňový doklad`
                : `${data.issuer.name} · Nejsem plátce DPH.`)}
          </Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              `Vystaveno v systému MechaniQ · Strana ${pageNumber} / ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}
