import {
  Alert,
  AlertDescription,
  AlertTitle,
  BarChart,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from '@databricks/appkit-ui/react';
import { pct, useJson } from '../lib/useJson';

interface Summary {
  sends: number;
  reported_open_rate: number;
  real_open_rate: number;
  machine_only_people: number;
  mislabeled_people: number;
  paused_people: number;
}

interface DomainRow {
  email_domain: string;
  sends: number;
  reported_open_rate: number;
  real_open_rate: number;
  machine_open_rate: number;
  reported_click_rate: number;
  bot_click_rate: number;
}

const SOURCE = 'Source: email sends Dec 2025 – Dec 2026, Northwind sample (Minerva)';

function Kpi({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-3xl tabular-nums">{value}</CardTitle>
      </CardHeader>
      <CardContent className="text-xs text-muted-foreground">{note}</CardContent>
    </Card>
  );
}

export function OverviewPage() {
  const summary = useJson<Summary>('/api/summary');
  const domains = useJson<DomainRow[]>('/api/domains');
  const s = summary.data;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-foreground">
          {s
            ? `Your dashboard says ${pct(s.reported_open_rate, 0)} of emails are opened. Real people open ${pct(s.real_open_rate, 0)}.`
            : 'How many of your email opens are real people?'}
        </h2>
        <p className="text-sm text-muted-foreground mt-1">{SOURCE}</p>
      </div>

      {summary.error && (
        <Alert variant="destructive">
          <AlertTitle>Could not load the summary</AlertTitle>
          <AlertDescription>{summary.error}. The Lakebase synced tables may still be loading.</AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {summary.loading || !s ? (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)
        ) : (
          <>
            <Kpi label="Reported open rate" value={pct(s.reported_open_rate)} note={`All opens, ${Number(s.sends).toLocaleString()} sends`} />
            <Kpi label="Real open rate" value={pct(s.real_open_rate)} note="Opens by a person (human-open flag)" />
            <Kpi
              label="Inflation"
              value={`${(s.reported_open_rate / s.real_open_rate).toFixed(1)}×`}
              note="Reported opens per real open"
            />
            <Kpi
              label="Mislabeled as engaged"
              value={Number(s.mislabeled_people).toLocaleString()}
              note={`Tagged engaged, zero real reads, under 5% chance it's luck · ${s.paused_people} paused`}
            />
          </>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>iCloud and me.com inflate opens most: Apple Mail loads every email</CardTitle>
          <CardDescription>Reported vs. real open rate, top 10 email domains by sends</CardDescription>
        </CardHeader>
        <CardContent>
          {domains.loading ? (
            <Skeleton className="h-80" />
          ) : domains.error || !domains.data ? (
            <p className="text-sm text-destructive">Could not load domains: {domains.error}</p>
          ) : (
            <BarChart
              data={domains.data.map((d) => ({
                domain: d.email_domain,
                'Reported open rate': Number(d.reported_open_rate),
                'Real open rate': Number(d.real_open_rate),
              }))}
              xKey="domain"
              yKey={['Reported open rate', 'Real open rate']}
              colorPalette="categorical"
              height={340}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
