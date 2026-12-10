import {
  Alert,
  AlertDescription,
  BarChart,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@databricks/appkit-ui/react';
import { useState } from 'react';
import { pct, useJson } from '../lib/useJson';

interface EmailType {
  email_type: string;
  kind: string;
  sends: number;
  real_read_rate: number;
  lift_vs_average: number;
}

interface TriggerRow {
  trigger_id: string;
  lead_id: string;
  trigger: string;
  recommended_email: string;
  days_ago: number;
  expected_read_rate: number;
  lift_vs_average: number;
  queued: boolean;
  paused: boolean;
}

const TRIGGERS: { key: string; label: string; what: string }[] = [
  { key: 'abandoned_checkout', label: 'Abandoned checkout', what: 'Started checkout in the last 30 days, no order since' },
  { key: 'first_purchase', label: 'First purchase', what: 'Placed their first order in the last 30 days' },
  { key: 'browse_abandonment', label: 'Browsed, no order', what: 'Viewed products in the last 30 days, no order since' },
  { key: 'new_signup', label: 'New sign-up', what: 'Signed up in the last 30 days, no order yet' },
];

export function SendPage() {
  const types = useJson<EmailType[]>('/api/email-types');
  const triggers = useJson<TriggerRow[]>('/api/triggers');
  const [active, setActive] = useState('abandoned_checkout');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const all = triggers.data ?? [];
  const rows = all.filter((r) => r.trigger === active);
  const open = rows.filter((r) => !r.queued && !r.paused);
  const info = TRIGGERS.find((t) => t.key === active);
  const best = types.data?.[0];
  const broadcast = types.data?.find((t) => t.kind === 'broadcast');

  const setQueued = (ids: string[], queued: boolean) =>
    triggers.setData((prev) => (prev ? prev.map((r) => (ids.includes(r.trigger_id) ? { ...r, queued } : r)) : prev));

  const queue = async (ids: string[]) => {
    if (ids.length === 0) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await fetch('/api/send-list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ triggerIds: ids }),
      });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      const body = (await res.json()) as { queued: string[] };
      setQueued(body.queued, true);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const unqueue = async (id: string) => {
    setSaveError(null);
    const res = await fetch(`/api/send-list/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) setQueued([id], false);
    else setSaveError(`${res.status} ${res.statusText}`);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-foreground">
          {best && broadcast
            ? `${best.email_type} emails are read ${pct(best.real_read_rate, 0)} of the time, twice the ${pct(broadcast.real_read_rate, 0)} of broadcasts`
            : 'Send the emails people actually read'}
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Real read = opened or clicked by a person, not a machine · Source: email sends Dec 2025 – Dec 2026
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Emails triggered by what a customer just did get read most</CardTitle>
          <CardDescription>Real read rate by email type (types with 1,000+ sends)</CardDescription>
        </CardHeader>
        <CardContent>
          {types.loading ? (
            <Skeleton className="h-80" />
          ) : types.error || !types.data ? (
            <p className="text-sm text-destructive">Could not load email types: {types.error}</p>
          ) : (
            <BarChart
              data={types.data.map((t) => ({ type: t.email_type, 'Real read rate': Number(t.real_read_rate) }))}
              xKey="type"
              yKey="Real read rate"
              orientation="horizontal"
              colorPalette="categorical"
              height={360}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Who to email next</CardTitle>
          <CardDescription>
            People who just did something that triggers a well-read email, who can receive email and are not paused.
            Adding them saves to the send list in Lakebase.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Tabs value={active} onValueChange={setActive}>
            <TabsList className="flex-wrap h-auto">
              {TRIGGERS.map((t) => (
                <TabsTrigger key={t.key} value={t.key}>
                  {t.label} ({all.filter((r) => r.trigger === t.key).length})
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {info?.what}
              {rows[0] ? ` · send "${rows[0].recommended_email}" · expected real read rate ${pct(rows[0].expected_read_rate)} (${Number(rows[0].lift_vs_average).toFixed(1)}× average)` : ''}
            </p>
            <Button disabled={saving || open.length === 0} onClick={() => void queue(open.map((r) => r.trigger_id))}>
              {saving ? 'Saving…' : `Add all ${open.length} to send list`}
            </Button>
          </div>

          {saveError && (
            <Alert variant="destructive">
              <AlertDescription>Could not save: {saveError}</AlertDescription>
            </Alert>
          )}

          {triggers.loading ? (
            <Skeleton className="h-72" />
          ) : triggers.error ? (
            <p className="text-sm text-destructive">Could not load people: {triggers.error}</p>
          ) : rows.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>Nobody to email for this trigger</EmptyTitle>
                <EmptyDescription>No reachable people did this in the last 30 days.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Lead</TableHead>
                  <TableHead>Recommended email</TableHead>
                  <TableHead className="text-right">Days ago</TableHead>
                  <TableHead className="text-right">Expected read rate</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.trigger_id}>
                    <TableCell className="font-mono text-xs">{r.lead_id}</TableCell>
                    <TableCell>{r.recommended_email}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.days_ago}</TableCell>
                    <TableCell className="text-right tabular-nums">{pct(r.expected_read_rate)}</TableCell>
                    <TableCell className="text-right">
                      {r.paused ? (
                        <Badge variant="secondary">Paused</Badge>
                      ) : r.queued ? (
                        <Button variant="ghost" size="sm" onClick={() => void unqueue(r.trigger_id)}>
                          On send list · undo
                        </Button>
                      ) : (
                        <Button variant="outline" size="sm" disabled={saving} onClick={() => void queue([r.trigger_id])}>
                          Add to send list
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <p className="text-xs text-muted-foreground">
            Counts come from a ~2% sample of the brand&apos;s audience. Expected read rates are each email type&apos;s past real read rate.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
