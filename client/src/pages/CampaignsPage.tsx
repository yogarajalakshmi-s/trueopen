import {
  Badge,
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
import { ArrowDown, ArrowUp } from 'lucide-react';
import { pct, useJson } from '../lib/useJson';

interface CampaignRow {
  campaign_id: string;
  campaign_name: string;
  sends: number;
  reported_open_rate: number;
  real_open_rate: number;
  real_click_rate: number;
  inflation_x: number;
  reported_rank: number;
  real_rank: number;
}

function Move({ from, to }: { from: number; to: number }) {
  const diff = from - to; // positive = moves up when ranked by real readers
  if (Math.abs(diff) < 5) return <span className="text-muted-foreground text-sm">≈</span>;
  return diff > 0 ? (
    <Badge variant="outline" className="text-success border-success gap-1">
      <ArrowUp className="h-3 w-3" />
      {diff}
    </Badge>
  ) : (
    <Badge variant="outline" className="text-destructive border-destructive gap-1">
      <ArrowDown className="h-3 w-3" />
      {-diff}
    </Badge>
  );
}

export function CampaignsPage() {
  const { data, loading, error } = useJson<CampaignRow[]>('/api/campaigns');
  const top = data?.[0];

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-foreground">
          {top
            ? `Your "best" campaign by opens ranks #${top.real_rank} of ${data?.length} by real readers`
            : 'Campaigns ranked by reported vs. real opens'}
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Campaigns with more than 800 sends · sorted by the dashboard&apos;s open rate · Source: email sends Dec 2025 – Dec 2026
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Reported rank vs. real rank</CardTitle>
          <CardDescription>Green arrows: better than the dashboard shows. Red: worse.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-96" />
          ) : error ? (
            <p className="text-sm text-destructive">Could not load campaigns: {error}</p>
          ) : !data || data.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>No campaigns yet</EmptyTitle>
                <EmptyDescription>The synced campaign table is empty. Re-run the Lakebase sync.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Campaign</TableHead>
                  <TableHead className="text-right">Sends</TableHead>
                  <TableHead className="text-right">Reported opens</TableHead>
                  <TableHead className="text-right">Real opens</TableHead>
                  <TableHead className="text-right">Inflation</TableHead>
                  <TableHead className="text-right">Reported rank</TableHead>
                  <TableHead className="text-right">Real rank</TableHead>
                  <TableHead className="text-right">Change</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((c) => (
                  <TableRow key={c.campaign_id}>
                    <TableCell>
                      <div className="font-medium">{c.campaign_id}</div>
                      <div className="text-xs text-muted-foreground truncate max-w-64">{c.campaign_name}</div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{Number(c.sends).toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">{pct(c.reported_open_rate)}</TableCell>
                    <TableCell className="text-right tabular-nums font-medium">{pct(c.real_open_rate)}</TableCell>
                    <TableCell className="text-right tabular-nums">{Number(c.inflation_x).toFixed(1)}×</TableCell>
                    <TableCell className="text-right tabular-nums">#{c.reported_rank}</TableCell>
                    <TableCell className="text-right tabular-nums font-medium">#{c.real_rank}</TableCell>
                    <TableCell className="text-right">
                      <Move from={Number(c.reported_rank)} to={Number(c.real_rank)} />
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
