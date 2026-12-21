import type {
  Content,
  CustomTableLayout,
  TDocumentDefinitions,
  TableCell,
} from 'pdfmake/interfaces';
import type { MonthlyReceipt } from './monthly-receipt';
import { RECEIPT_TIME_ZONE } from './monthly-receipt';

const money =
  /**
   * Formatiert einen Betrag aus ganzen Cent als deutsche Euro-Währung.
   * @param n - Betrag in ganzen Cent.
   * @returns Formatierter Eurobetrag mit zwei Nachkommastellen.
   */
  (n: number) =>
    new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(n / 100);
const date =
  /**
   * Formatiert ein Datum für die deutsche Anzeige in Europe/Berlin.
   * @param value - ISO-Datum beziehungsweise UTC-Zeitstempel.
   * @returns Lesbare Datumsangabe; die Verwaltungsansicht zeigt für fehlende Werte einen Gedankenstrich.
   */
  (value: string) =>
    new Date(value.length === 10 ? value + 'T12:00:00Z' : value).toLocaleDateString('de-DE', {
      timeZone: RECEIPT_TIME_ZONE,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
const dateTime =
  /**
   * Formatiert den Erstellungszeitpunkt des Belegs mit Berliner Datum und Uhrzeit.
   * @param value - ISO-Datum beziehungsweise UTC-Zeitstempel.
   * @returns Deutsches Datum mit Stunden und Minuten.
   */
  (value: string) =>
    new Date(value).toLocaleString('de-DE', {
      timeZone: RECEIPT_TIME_ZONE,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
const navy = '#1A3560',
  ink = '#0D1A2E',
  muted = '#48526A',
  cream = '#FFFFFF',
  sand = '#48526A',
  line = '#E3DED5';
const tableLayout: CustomTableLayout = {
  /**
   * Bestimmt die horizontale Linienstärke im PDF-Tabellenlayout.
   * @param i - Nullbasierter Zeilenindex beziehungsweise aktuelle Buchungsposition.
   * @returns Linienstärke in PDF-Punkten.
   */
  hLineWidth: (i) => (i === 0 ? 0 : 0.5),
  /**
   * Bestimmt die vertikale Linienstärke im PDF-Tabellenlayout.
   * @returns Linienstärke in PDF-Punkten.
   */
  vLineWidth: () => 0,
  /**
   * Wählt die horizontale Linienfarbe aus dem Vereinsdesign.
   * @returns CSS-Farbwert der Tabellenlinie.
   */
  hLineColor: () => line,
  /**
   * Bestimmt den linken Innenabstand der PDF-Tabellenzelle.
   * @returns Abstand in PDF-Punkten.
   */
  paddingLeft: () => 8,
  /**
   * Bestimmt den rechten Innenabstand der PDF-Tabellenzelle.
   * @returns Abstand in PDF-Punkten.
   */
  paddingRight: () => 8,
  /**
   * Bestimmt den oberen Innenabstand der PDF-Tabellenzelle.
   * @returns Abstand in PDF-Punkten.
   */
  paddingTop: () => 2.5,
  /**
   * Bestimmt den unteren Innenabstand der PDF-Tabellenzelle.
   * @returns Abstand in PDF-Punkten.
   */
  paddingBottom: () => 2.5,
  /**
   * Wählt die Hintergrundfarbe der PDF-Tabellenzeile.
   * @param i - Nullbasierter Zeilenindex beziehungsweise aktuelle Buchungsposition.
   * @returns Farbwert oder null für eine ungefüllte Zeile.
   */
  fillColor: (i) => (i === 0 ? cream : null),
};
const head =
  /**
   * Erstellt eine im Vereinsdesign formatierte Tabellenkopf-Zelle für den Beleg.
   * @param text - Lesbare Tabellenkopf-Beschriftung.
   * @param right - Wahr für rechtsbündige Geldspalten, sonst linksbündig.
   * @returns Fett gesetzte Tabellenkopf-Zelle mit passender Ausrichtung.
   */
  (text: string, right = false): TableCell => ({
    text,
    bold: true,
    color: navy,
    fontSize: 8.5,
    alignment: right ? 'right' : 'left',
  });
const stampWidth = (62.5 * 72) / 25.4,
  stampHeight = (20 * 72) / 25.4;

/**
 * Erstellt den druckbaren Monatsbeleg mit getrennter Bargeld- und Überweisungsübersicht.
 * @param report - Serverseitig freigegebener Monatsbericht mit Geldbeträgen in ganzen Cent.
 * @param logo - Lokal geladenes Vereinslogo als Data-URL für die PDF-Einbettung.
 * @returns PDF-Dokumentdefinition mit historischem Verzehr, Zahlungseingängen und reserviertem Stempelfeld.
 */
export function receiptDocument(report: MonthlyReceipt, logo: string): TDocumentDefinitions {
  const payerRows: TableCell[][] = report.payers.map(
    /**
     * Überführt die fachlichen Werte in eine Exportzeile mit getrennten Geld- und Beschriftungsspalten.
     * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
     * @returns Exportzeile mit lesbaren Beträgen in Euro; historische Einzelpreise bleiben erhalten.
     */
    (p) => [
      { text: p.name, bold: true },
      p.kind === 'member' ? 'Mitglied' : 'Gast',
      { text: money(p.consumed), alignment: 'right' },
      { text: money(p.paid), alignment: 'right', bold: true },
    ],
  );
  if (!payerRows.length)
    payerRows.push([
      {
        text: 'Keine Barzahlungseingänge in diesem Monat.',
        colSpan: 4,
        color: muted,
        margin: [0, 8, 0, 8],
      },
      {},
      {},
      {},
    ]);
  const content: Content[] = [
    {
      columns: [
        {
          width: '*',
          stack: [
            {
              text: 'SV OG Kaufungen 1951 e.V.',
              fontSize: 10,
              bold: true,
              color: navy,
              margin: [0, 0, 0, 4],
            },
            { text: 'Einnahmenbeleg Gastronomie', fontSize: 22, bold: true, color: navy },
            { text: report.monthLabel, fontSize: 14, color: muted, margin: [0, 4, 0, 0] },
          ],
        },
        { image: logo, width: 43 },
      ],
      columnGap: 20,
      margin: [0, 0, 0, 10],
    },
    {
      columns: [
        { text: [{ text: 'Belegreferenz: ', bold: true }, report.reference] },
        { text: 'Erstellt: ' + dateTime(report.createdAt), alignment: 'right' },
      ],
      fontSize: 8.5,
      color: muted,
      margin: [0, 0, 0, 5],
    },
    {
      columns: [
        {
          text:
            'Zahlungszeitraum: ' +
            date(report.start) +
            ' bis ' +
            date(report.end) +
            ' (einschließlich)',
        },
        { text: 'Erstellt durch: ' + report.createdBy, alignment: 'right' },
      ],
      fontSize: 8.5,
      color: muted,
      margin: [0, 0, 0, 10],
    },
    {
      table: {
        widths: ['*', '*', '*'],
        body: [
          [
            {
              stack: [
                { text: 'TATSÄCHLICH BAR EINGEGANGEN', fontSize: 8, color: sand, bold: true },
                {
                  text: money(report.totalCash),
                  fontSize: 25,
                  bold: true,
                  color: ink,
                  margin: [0, 7, 0, 0],
                },
              ],
              fillColor: cream,
            },
            {
              stack: [
                { text: 'PER BANK EINGEGANGEN', fontSize: 8, color: sand },
                {
                  text: money(report.totalBank),
                  fontSize: 22,
                  bold: true,
                  color: ink,
                  margin: [0, 9, 0, 0],
                },
              ],
              fillColor: cream,
            },
            {
              stack: [
                { text: 'GESAMTEINNAHMEN', fontSize: 8, color: sand },
                {
                  text: money(report.totalReceived),
                  fontSize: 22,
                  bold: true,
                  color: ink,
                  margin: [0, 9, 0, 0],
                },
              ],
              fillColor: cream,
            },
          ],
        ],
      },
      layout: {
        /**
         * Bestimmt die horizontale Linienstärke im PDF-Tabellenlayout.
         * @returns Linienstärke in PDF-Punkten.
         */
        hLineWidth: () => 0.5,
        /**
         * Wählt die horizontale Linienfarbe aus dem Vereinsdesign.
         * @returns CSS-Farbwert der Tabellenlinie.
         */
        hLineColor: () => line,
        /**
         * Bestimmt die vertikale Linienstärke im PDF-Tabellenlayout.
         * @returns Linienstärke in PDF-Punkten.
         */
        vLineWidth: () => 0,
        /**
         * Bestimmt den linken Innenabstand der PDF-Tabellenzelle.
         * @returns Abstand in PDF-Punkten.
         */
        paddingLeft: () => 12,
        /**
         * Bestimmt den rechten Innenabstand der PDF-Tabellenzelle.
         * @returns Abstand in PDF-Punkten.
         */
        paddingRight: () => 12,
        /**
         * Bestimmt den oberen Innenabstand der PDF-Tabellenzelle.
         * @returns Abstand in PDF-Punkten.
         */
        paddingTop: () => 8,
        /**
         * Bestimmt den unteren Innenabstand der PDF-Tabellenzelle.
         * @returns Abstand in PDF-Punkten.
         */
        paddingBottom: () => 8,
      },
      margin: [0, 0, 0, 12],
    },
    // Reserve the stamp before any variable-length table so it always stays on page one.
    {
      columns: [
        {
          width: '*',
          text: 'Die Gesamteinnahmen umfassen die tatsächlich eingegangenen Barzahlungen und Banküberweisungen dieses Monats, auch für Verzehr aus Vormonaten. Die Bargeldsumme bleibt separat ausgewiesen. Eine ausgestellte Rechnung allein ist noch kein Zahlungseingang.',
          fontSize: 9,
          color: muted,
          lineHeight: 1.25,
        },
        {
          width: stampWidth,
          stack: [
            { text: 'Buchungsstempel', fontSize: 8, color: muted, margin: [0, 0, 0, 5] },
            {
              canvas: [
                {
                  type: 'rect',
                  x: 0,
                  y: 0,
                  w: stampWidth,
                  h: stampHeight,
                  lineWidth: 0.5,
                  lineColor: line,
                },
              ],
            },
          ],
        },
      ],
      columnGap: 24,
      unbreakable: true,
      margin: [0, 0, 0, 10],
    },
    { text: '1. Bar zahlende Mitglieder und Gäste', style: 'section', margin: [0, 0, 0, 8] },
    {
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: ['*', 50, 88, 88],
        body: [
          [
            head('Person'),
            head('Status'),
            head('Verzehr im Monat', true),
            head('Bar erhalten', true),
          ],
          ...payerRows,
          [
            { text: 'Summe der aufgeführten Personen', bold: true, colSpan: 2, fillColor: cream },
            {},
            {
              text: money(report.payerConsumption),
              alignment: 'right',
              bold: true,
              fillColor: cream,
            },
            {
              text: money(report.totalCash),
              alignment: 'right',
              bold: true,
              color: navy,
              fillColor: cream,
            },
          ],
        ],
      },
      layout: tableLayout,
      fontSize: 9,
      margin: [0, 0, 0, 10],
    },
    {
      text: 'Die Verzehrspalte zeigt nur den Verzehr im ausgewählten Monat. Sie kann von der Zahlung abweichen, zum Beispiel bei Teilzahlungen oder Ausgleich älterer Forderungen.',
      fontSize: 8,
      color: muted,
      lineHeight: 1.2,
      margin: [0, 0, 0, 12],
    },
    {
      table: {
        widths: ['*', 110],
        body: [
          [
            {
              text: 'Zusatzinformation: gesamter gebuchter Monatsverzehr',
              bold: true,
              color: navy,
            },
            { text: money(report.totalConsumption), alignment: 'right', bold: true, color: navy },
          ],
          [
            {
              text: 'Alle Personen, auch ohne Zahlung. Kein zusätzlicher Geldeingang.',
              fontSize: 8,
              color: muted,
            },
            {
              text: report.bookingCount + ' Verzehrbuchungen',
              fontSize: 8,
              color: muted,
              alignment: 'right',
            },
          ],
        ],
      },
      layout: {
        /**
         * Bestimmt die horizontale Linienstärke im PDF-Tabellenlayout.
         * @returns Linienstärke in PDF-Punkten.
         */
        hLineWidth: () => 0,
        /**
         * Bestimmt die vertikale Linienstärke im PDF-Tabellenlayout.
         * @returns Linienstärke in PDF-Punkten.
         */
        vLineWidth: () => 0,
        /**
         * Wählt die Hintergrundfarbe der PDF-Tabellenzeile.
         * @returns Farbwert oder null für eine ungefüllte Zeile.
         */
        fillColor: () => cream,
        /**
         * Bestimmt den linken Innenabstand der PDF-Tabellenzelle.
         * @returns Abstand in PDF-Punkten.
         */
        paddingLeft: () => 10,
        /**
         * Bestimmt den rechten Innenabstand der PDF-Tabellenzelle.
         * @returns Abstand in PDF-Punkten.
         */
        paddingRight: () => 10,
        /**
         * Bestimmt den oberen Innenabstand der PDF-Tabellenzelle.
         * @returns Abstand in PDF-Punkten.
         */
        paddingTop: () => 5,
        /**
         * Bestimmt den unteren Innenabstand der PDF-Tabellenzelle.
         * @returns Abstand in PDF-Punkten.
         */
        paddingBottom: () => 5,
      },
      fontSize: 9,
    },
  ];
  if (!report.bankPayments.length)
    content.push({
      text: 'Banküberweisungen in diesem Monat: 0,00 EUR. Kein zusätzlicher Bargeldeingang.',
      fontSize: 8,
      color: muted,
      margin: [0, 12, 0, 0],
    });
  if (report.payments.length) {
    content.push(
      {
        text: '2. Einzelne Barzahlungseingänge',
        style: 'section',
        pageBreak: 'before',
        margin: [0, 0, 0, 8],
      },
      {
        text: report.monthLabel + ' | ' + report.reference,
        fontSize: 9,
        color: muted,
        margin: [0, 0, 0, 12],
      },
      {
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: [60, '*', 75, 100],
          body: [
            [
              head('Zahlungsdatum'),
              head('Person / Zahlungsreferenz'),
              head('Betrag', true),
              head('Erfasst durch'),
            ],
            ...report.payments.map(
              /**
               * Überführt die fachlichen Werte in eine Exportzeile mit getrennten Geld- und Beschriftungsspalten.
               * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
               * @returns Exportzeile mit lesbaren Beträgen in Euro; historische Einzelpreise bleiben erhalten.
               */
              (p) =>
                [
                  date(p.date),
                  {
                    stack: [
                      { text: p.name, bold: true },
                      { text: p.id, fontSize: 7, color: muted, margin: [0, 3, 0, 0] },
                    ],
                  },
                  { text: money(p.amount), alignment: 'right', bold: true },
                  p.actor,
                ] as TableCell[],
            ),
            [
              { text: 'Summe Barzahlungseingänge', bold: true, colSpan: 2, fillColor: cream },
              {},
              {
                text: money(report.totalCash),
                alignment: 'right',
                bold: true,
                color: navy,
                fillColor: cream,
              },
              { text: '', fillColor: cream },
            ],
          ],
        },
        layout: tableLayout,
        fontSize: 8.5,
        margin: [0, 0, 0, 18],
      },
    );
  }
  if (report.bankPayments.length)
    content.push(
      {
        text: (report.payments.length ? '3. ' : '2. ') + 'Banküberweisungen - Zahlungseingänge',
        style: 'section',
        pageBreak: report.bankPayments.length ? 'before' : undefined,
        margin: [0, 18, 0, 8],
      },
      {
        text:
          'Im Monat per Banküberweisung erhalten: ' +
          money(report.totalBank) +
          '. Diese Zahlungen gleichen die Personenkonten aus und sind NICHT in der Bargeldsumme enthalten.',
        fontSize: 9,
        color: muted,
        margin: [0, 0, 0, 12],
      },
    );
  if (report.bankPayments.length) {
    content.push(
      {
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: ['*', 50, 88, 88],
          body: [
            [
              head('Person'),
              head('Status'),
              head('Verzehr im Monat', true),
              head('Überweisung', true),
            ],
            ...report.bankPayers.map(
              /**
               * Überführt die fachlichen Werte in eine Exportzeile mit getrennten Geld- und Beschriftungsspalten.
               * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
               * @returns Exportzeile mit lesbaren Beträgen in Euro; historische Einzelpreise bleiben erhalten.
               */
              (p) =>
                [
                  { text: p.name, bold: true },
                  p.kind === 'member' ? 'Mitglied' : 'Gast',
                  { text: money(p.consumed), alignment: 'right' },
                  { text: money(p.paid), alignment: 'right', bold: true },
                ] as TableCell[],
            ),
            [
              { text: 'Summe Überweisungen (kein Bargeldeingang)', colSpan: 3, bold: true },
              {},
              {},
              { text: money(report.totalBank), alignment: 'right', bold: true },
            ],
          ],
        },
        layout: tableLayout,
        fontSize: 9,
        margin: [0, 0, 0, 10],
      },
      {
        text: 'Bei gemischten Zahlungsarten erscheint eine Person in beiden Abschnitten. Ihre Verzehrbeträge dürfen nicht addiert werden.',
        fontSize: 8,
        color: muted,
        margin: [0, 0, 0, 10],
      },
      { text: 'Einzelne Überweisungseingänge', style: 'section', margin: [0, 0, 0, 8] },
      {
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: [60, '*', 75, 100],
          body: [
            [
              head('Zahlungsdatum'),
              head('Person / Zahlungsreferenz'),
              head('Betrag', true),
              head('Erfasst durch'),
            ],
            ...report.bankPayments.map(
              /**
               * Überführt die fachlichen Werte in eine Exportzeile mit getrennten Geld- und Beschriftungsspalten.
               * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
               * @returns Exportzeile mit lesbaren Beträgen in Euro; historische Einzelpreise bleiben erhalten.
               */
              (p) =>
                [
                  date(p.date),
                  {
                    stack: [
                      { text: p.name, bold: true },
                      { text: p.id, fontSize: 7, color: muted, margin: [0, 3, 0, 0] },
                    ],
                  },
                  { text: money(p.amount), alignment: 'right', bold: true },
                  p.actor,
                ] as TableCell[],
            ),
            [
              { text: 'Summe Banküberweisungen', bold: true, colSpan: 2 },
              {},
              { text: money(report.totalBank), alignment: 'right', bold: true },
              '',
            ],
          ],
        },
        layout: tableLayout,
        fontSize: 8.5,
      },
    );
  }
  return {
    pageSize: 'A4',
    pageMargins: [40, 36, 40, 52],
    defaultStyle: { font: 'Roboto', fontSize: 9, color: ink },
    info: {
      title: `Einnahmenbeleg Gastronomie - ${report.monthLabel}`,
      author: 'SV OG Kaufungen 1951 e.V.',
      subject: report.reference + ' - Barzahlungseingänge nach Zahlungsdatum',
      keywords: 'Gastronomie, Barzahlungen, Banküberweisungen, Monatsbeleg',
    },
    styles: { section: { fontSize: 12, bold: true, color: navy } },
    content,
    /**
     * Erstellt den PDF-Seitenfuß mit Belegreferenz und Seitenzählung.
     * @param page - Aktuelle PDF-Seitennummer ab eins.
     * @param total - Gesamtanzahl der PDF-Seiten.
     * @returns Fußbereich im Vereinsdesign mit PDF-Punktabständen.
     */
    footer: (page, total) => ({
      columns: [
        { text: 'SV OG Kaufungen | ' + report.reference, fontSize: 7.5, color: muted },
        { text: `Seite ${page} von ${total}`, fontSize: 7.5, color: muted, alignment: 'right' },
      ],
      margin: [40, 20, 40, 0],
    }),
  };
}
type PdfMake = typeof import('pdfmake/build/pdfmake');
const unwrap =
  /**
   * Löst ein ESM- oder CommonJS-Modul auf dessen verwendbaren Export auf.
   * @param module - Importiertes Modul mit optionalem Default-Export.
   * @returns Default-Export oder unverändertes Modul im angeforderten Typ.
   */
  <T>(module: unknown): T => ((module as { default?: unknown }).default || module) as T;
let library: Promise<PdfMake> | undefined;
/**
 * Lädt und initialisiert PDF-Erzeugung und eingebettete Schriften genau einmal.
 * @remarks Netzwerkzugriffe aus PDF-Inhalten sind gesperrt. Ein fehlgeschlagener Import kann erneut versucht werden.
 * @returns Initialisierte PDF-Bibliothek.
 * @throws Error Wenn PDF-Code oder Schriftmodul nicht geladen beziehungsweise initialisiert werden können.
 */
async function loadLibrary(): Promise<PdfMake> {
  library ??= Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/vfs_fonts')])
    .then(
      /**
       * Initialisiert die PDF-Bibliothek mit den lokal importierten Schriften.
       * @param entry - Zusammengehörige Werte des Verarbeitungsschritts in der Reihenfolge der Destrukturierung.
       * @returns PDF-Bibliothek mit eingebetteten Schriften und gesperrten URL-Abrufen.
       */
      ([module, fonts]) => {
        const pdfMake = unwrap<PdfMake>(module);
        pdfMake.addVirtualFileSystem(unwrap<Record<string, string>>(fonts));
        pdfMake.setUrlAccessPolicy(
          /**
           * Verhindert externe Ressourcenabrufe aus dem lokal erzeugten PDF.
           * @returns Immer falsch; PDF-Inhalte dürfen keine URLs nachladen.
           */
          () => false,
        );
        return pdfMake;
      },
    )
    .catch(
      /**
       * Verwirft die fehlgeschlagene PDF-Initialisierung, damit ein erneuter Versuch möglich ist.
       * @param error - Ursprünglicher Lade- oder API-Fehler.
       * @throws Error Gibt den Import- oder Initialisierungsfehler unverändert weiter.
       */
      (error) => {
        library = undefined;
        throw error;
      },
    );
  return library;
}
/**
 * Erzeugt den Monatsbeleg als lokal herunterladbare PDF-Datei.
 * @param report - Serverseitig freigegebener Monatsbericht mit Geldbeträgen in ganzen Cent.
 * @param logo - Lokal geladenes Vereinslogo als Data-URL für die PDF-Einbettung.
 * @returns Fertiger PDF-Blob.
 * @throws Error Wenn Laden der PDF-Bibliothek oder PDF-Erzeugung fehlschlägt.
 */
export async function createReceiptPdf(report: MonthlyReceipt, logo: string): Promise<Blob> {
  const pdfMake = await loadLibrary();
  return pdfMake.createPdf(receiptDocument(report, logo)).getBlob();
}
