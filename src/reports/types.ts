export type Audience = 'Board' | 'Investors' | 'Management team';
export type Length = 'Brief' | 'Standard' | 'Detailed';

export interface TableBlock { title?: string; columns: string[]; rows: string[][]; note?: string }
export interface ChartBlock { kind: 'bars' | 'line'; title: string; years: string[]; series: { name: string; color: string; v: number[] }[] }

export interface ReportOptions { templateId: string; audience: Audience; length: Length; month: string | null; extra: string }

export type SectionStatus = 'pending' | 'generating' | 'done' | 'edited' | 'error';
export interface ReportSection {
  id: string; title: string; kind: 'narrative' | 'advice' | 'summary';
  body: string; status: SectionStatus; error?: string; unverified: string[];
  tables: TableBlock[]; charts: ChartBlock[]; // frozen at generation so the report matches its narrative
}
export interface ReportDoc {
  id: string; templateId: string; name: string; createdAt: string; asOf: string; model: string;
  options: ReportOptions; sections: ReportSection[];
}
