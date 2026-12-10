import {
  Alert,
  AlertDescription,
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
} from '@databricks/appkit-ui/react';
import { useState } from 'react';
import { useJson } from '../lib/useJson';

interface PersonRow {
  lead_id: string;
  emails_received: number;
  reported_opens: number;
  real_opens: number;
  email_domain: string;
  current_tier: string;
  chance_zero_by_luck: number;
  paused: boolean;
}

const TIER_LABEL: Record<string, string> = {
  highly_active: 'Highly active',
  active: 'Active',
  at_risk: 'At risk',
};

export function PeoplePage() {
  const { data, loading, error, setData } = useJson<PersonRow[]>('/api/people');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const unpaused = (data ?? []).filter((p) => !p.paused);

  const markPaused = (ids: string[], paused: boolean) =>
    setData((prev) => (prev ? prev.map((p) => (ids.includes(p.lead_id) ? { ...p, paused } : p)) : prev));

  const pause = async (ids: string[]) => {
    if (ids.length === 0) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await fetch('/api/pause', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadIds: ids, reason: 'machine_only_opens' }),
      });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      markPaused(ids, true);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const resume = async (id: string) => {
    setSaveError(null);
    const res = await fetch(`/api/pause/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) markPaused([id], false);
    else setSaveError(`${res.status} ${res.statusText}`);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-foreground">
            {data ? `${data.length} people are tagged as engaged but have never opened an email themselves` : 'People who only look engaged'}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Every recorded open came from a machine (e.g. Apple Mail privacy loading). Only people with enough emails
            that zero real reads is unlikely to be luck (under 5% chance) are listed. Pausing saves to Lakebase.
          </p>
        </div>
        <Button disabled={saving || unpaused.length === 0} onClick={() => void pause(unpaused.map((p) => p.lead_id))}>
          {saving ? 'Saving…' : `Pause emails to all ${unpaused.length}`}
        </Button>
      </div>

      {saveError && (
        <Alert variant="destructive">
          <AlertDescription>Could not save: {saveError}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Machine-only openers still tagged active, highly active or at risk</CardTitle>
          <CardDescription>
            Sorted by how unlikely their zero real reads is to be chance · Source: email sends Dec 2025 – Dec 2026
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-96" />
          ) : error ? (
            <p className="text-sm text-destructive">Could not load people: {error}</p>
          ) : !data || data.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>Nobody to review</EmptyTitle>
                <EmptyDescription>No one is tagged as engaged with enough emails to rule out luck.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Lead</TableHead>
                  <TableHead>Current tag</TableHead>
                  <TableHead>Domain</TableHead>
                  <TableHead className="text-right">Emails</TableHead>
                  <TableHead className="text-right">Reported opens</TableHead>
                  <TableHead className="text-right">Real opens</TableHead>
                  <TableHead className="text-right">Chance it&apos;s luck</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((p) => (
                  <TableRow key={p.lead_id}>
                    <TableCell className="font-mono text-xs">{p.lead_id}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">{TIER_LABEL[p.current_tier] ?? p.current_tier}</Badge>
                    </TableCell>
                    <TableCell>{p.email_domain}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.emails_received}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.reported_opens}</TableCell>
                    <TableCell className="text-right tabular-nums font-medium">{p.real_opens}</TableCell>
                    <TableCell className="text-right tabular-nums">{(Number(p.chance_zero_by_luck) * 100).toFixed(1)}%</TableCell>
                    <TableCell className="text-right">
                      {p.paused ? (
                        <Button variant="ghost" size="sm" onClick={() => void resume(p.lead_id)}>
                          Paused · undo
                        </Button>
                      ) : (
                        <Button variant="outline" size="sm" disabled={saving} onClick={() => void pause([p.lead_id])}>
                          Pause emails
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
