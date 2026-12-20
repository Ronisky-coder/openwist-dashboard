import { Callout, Card, PageTitle } from '../components/ui';

const LIMITS: [string, string, string][] = [
  ['Forecast timing', 'Annual periods only; linear hiring and simplified annual revenue.', 'Monthly integrated forecast for at least 24 months, then annual years 3–5.'],
  ['Revenue recognition', 'Contract counts multiplied by average contract value, fully recognised in the signing year.', 'Contract register with start dates, milestones, renewals and recognised revenue.'],
  ['Subscriptions', 'Year-end subscribers averaged between years.', 'Monthly bridge: opening, new, churned, closing, ARPU, cohort retention.'],
  ['API usage', 'Average customers × average monthly spend.', 'Active paying accounts, tokens/requests, unit price, GPU cost and margin.'],
  ['Serving costs', 'Revenue percentage proxies.', 'Unit economics by model, hardware, cloud, utilisation, power and support.'],
  ['People', 'Average of opening and closing headcount.', 'Role-by-role plan: start date, salary, statutory cost, benefits.'],
  ['Tax', 'Tax on positive pre-tax income only.', 'Loss carry-forwards, adjustments, VAT and current tax advice.'],
  ['Fixed assets', "Each year's capex is depreciated over its useful life from that year's figure, with no vintage schedule. Earlier purchases do not continue to depreciate.", 'Asset register with in-service dates, useful lives and disposals.'],
  ['Financing', 'Equity funding inputs only; no debt schedule.', 'Funding pipeline with probability, conditions, timing, dilution and debt repayments.'],
  ['Working capital', 'DSO, DPO and deferred-revenue percentages.', 'Invoice-level ageing, collection curves, supplier terms and billing schedules.'],
  ['Currency', 'One KES/USD assumption, not a full FX model.', 'Currency-by-currency revenue, cost, settlement and translation.'],
  ['Controls', 'Core accounting tie-outs and cash flags.', 'Input validation, protection, audit trail, change log and close controls (partly provided by this app).'],
];

export function Notes() {
  return (
    <>
      <PageTitle title="Model notes & limitations">What this model is, what it is not, and what to build next. These are the next development backlog, not hidden defects.</PageTitle>
      <Callout><b>A model is not a prophecy.</b> It makes assumptions visible so management can test them, compare them with results and change course early. Never defend a forecast merely because the arithmetic works: first ask whether the operating assumptions are true, achievable, funded and owned by someone.</Callout>
      <Card title="Known simplifications (handbook section 13)" className="mb">
        <table className="plain"><thead><tr><th>Area</th><th>Current simplification</th><th>Recommended next development</th></tr></thead>
          <tbody>{LIMITS.map(([a, b, c]) => <tr key={a}><td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{a}</td><td>{b}</td><td className="muted">{c}</td></tr>)}</tbody></table>
      </Card>
      <div className="grid g2">
        <Card title="How this app relates to the Excel workbook">
          <p>The calculation engine is a line-by-line port of the Openwist workbook and is tested against its stored results (Base case), including the handbook figures: revenue KES 13.60m (2027E) and 879.46m (2031E), 2031E ending cash KES 262.45m, and zero on every check.</p>
          <p>Two deliberate differences: opening cash is treated as opening paid-in capital so the balance sheet still balances if it is not zero; and annual actuals count only months ticked as closed.</p>
          <p className="muted">One behaviour carried over from the workbook: supplier payables use <code className="k">(payroll + scaled non-payroll) × opex multiplier</code>, so in Downside and Upside the multiplier is applied twice to non-payroll cost in that one line (the P&amp;L is unaffected).</p>
        </Card>
        <Card title="CEO questions to ask in every review">
          <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 5 }}>
            <li><b>Revenue:</b> which customer or contract creates this number? Signed, recurring, billed or only expected?</li>
            <li><b>Price:</b> list price or amount collected after discounts, credits and fees?</li>
            <li><b>Delivery:</b> can the team deliver at the assumed cost and quality?</li>
            <li><b>Hiring:</b> what work justifies each role and when does it start?</li>
            <li><b>Cash:</b> what if customers pay 30 or 60 days late?</li>
            <li><b>Funding:</b> received, committed, conditional or merely discussed?</li>
            <li><b>Risk:</b> which one assumption, if wrong, hurts most?</li>
            <li><b>Action:</b> who owns the correction, and by when?</li>
          </ul>
        </Card>
      </div>
    </>
  );
}
