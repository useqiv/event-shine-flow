import React, { useState } from 'react';
import { getContestDisplayVotes } from '@/lib/contestVotes';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import AdminLayout from '@/components/layout/AdminLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from '@/components/ui/table';
import { supabase } from '@/integrations/supabase/client';
import { format } from 'date-fns';
import { 
  ArrowLeft, 
  Calendar, 
  Users, 
  Vote, 
  DollarSign, 
  Trophy,
  Building2,
  Eye,
  Pause,
  Play,
  Pencil,
  Plus,
  Ban,
  CheckCircle2,
  QrCode,
} from 'lucide-react';
import { ContestQRDialog } from '@/components/org/ContestQRDialog';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import EditContestDialog from '@/components/admin/EditContestDialog';

const AdminContestDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [contestQrOpen, setContestQrOpen] = useState(false);
  const [addVotesOpen, setAddVotesOpen] = useState(false);
  const [selectedContestant, setSelectedContestant] = useState<{ id: string; name: string } | null>(null);
  const [voteQuantity, setVoteQuantity] = useState('1');
  const [addingVotes, setAddingVotes] = useState(false);
  const [togglingRecordVotes, setTogglingRecordVotes] = useState(false);
  const [togglingExcludeFromTotals, setTogglingExcludeFromTotals] = useState(false);

  const { data: contest, isLoading: contestLoading } = useQuery({
    queryKey: ['admin-contest-detail', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contests')
        .select(`
          *,
          contestants (count),
          votes (count)
        `)
        .eq('id', id)
        .single();
      
      if (error) throw error;
      return data;
    },
    enabled: !!id
  });

  const { data: contestants, isLoading: contestantsLoading } = useQuery({
    queryKey: ['admin-contest-contestants', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contestants')
        .select('*')
        .eq('contest_id', id)
        .order('vote_count', { ascending: false });
      
      if (error) throw error;
      return data;
    },
    enabled: !!id
  });

  const { data: recentVotes } = useQuery({
    queryKey: ['admin-contest-recent-votes', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('votes')
        .select(`
          *,
          contestants (name)
        `)
        .eq('contest_id', id)
        .order('created_at', { ascending: false })
        .limit(10);
      
      if (error) throw error;
      return data;
    },
    enabled: !!id
  });

  const { data: organization } = useQuery({
    queryKey: ['admin-contest-organization', contest?.organization_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('full_name, email')
        .eq('id', contest?.organization_id)
        .single();
      
      if (error) throw error;
      return data;
    },
    enabled: !!contest?.organization_id
  });

  const toggleContestStatus = async () => {
    if (!contest) return;
    
    const { error } = await supabase
      .from('contests')
      .update({ is_active: !contest.is_active })
      .eq('id', contest.id);

    if (error) {
      toast.error('Failed to update contest');
    } else {
      toast.success(contest.is_active ? 'Contest paused' : 'Contest activated');
      queryClient.invalidateQueries({ queryKey: ['admin-contest-detail', id] });
      queryClient.invalidateQueries({ queryKey: ['admin-all-contests'] });
    }
  };

  const toggleRecordVotesAfterPayment = async () => {
    if (!contest) return;
    setTogglingRecordVotes(true);
    const nextValue = !(contest.record_votes_after_payment ?? true);

    const { error } = await supabase
      .from('contests')
      .update({ record_votes_after_payment: nextValue })
      .eq('id', contest.id);

    if (error) {
      toast.error('Failed to update vote recording setting');
    } else {
      toast.success(
        nextValue
          ? 'Votes will be recorded after payment'
          : 'Votes will NOT be recorded after payment'
      );
      queryClient.invalidateQueries({ queryKey: ['admin-contest-detail', id] });
      queryClient.invalidateQueries({ queryKey: ['admin-all-contests'] });
      queryClient.invalidateQueries({ queryKey: ['contests'] });
    }
    setTogglingRecordVotes(false);
  };

  const toggleExcludeVotesFromTotals = async () => {
    if (!contest) return;
    setTogglingExcludeFromTotals(true);
    const nextValue = !(contest.exclude_votes_from_totals ?? false);

    const { error } = await supabase
      .from('contests')
      .update({ exclude_votes_from_totals: nextValue })
      .eq('id', contest.id);

    if (error) {
      toast.error('Failed to update contestant-only votes setting');
    } else {
      toast.success(
        nextValue
          ? 'New votes will credit contestants only (not total votes, revenue, or net revenue)'
          : 'New votes will count toward total votes, revenue, and net revenue again'
      );
      queryClient.invalidateQueries({ queryKey: ['admin-contest-detail', id] });
      queryClient.invalidateQueries({ queryKey: ['admin-all-contests'] });
      queryClient.invalidateQueries({ queryKey: ['contests'] });
    }
    setTogglingExcludeFromTotals(false);
  };

  const openAddVotes = (contestant: { id: string; name: string }) => {
    setSelectedContestant(contestant);
    setVoteQuantity('1');
    setAddVotesOpen(true);
  };

  const handleAddVotes = async () => {
    if (!contest || !selectedContestant || !user?.id) return;

    const quantity = Number.parseInt(voteQuantity, 10);
    if (!Number.isFinite(quantity) || quantity < 1) {
      toast.error('Enter a valid vote quantity (1 or more)');
      return;
    }

    setAddingVotes(true);
    try {
      const { error } = await supabase.from('votes').insert({
        user_id: user.id,
        contest_id: contest.id,
        contestant_id: selectedContestant.id,
        quantity,
        amount_paid: 0,
        currency: contest.vote_currency || 'NGN',
        payment_method: 'admin',
        guest_name: 'Admin adjustment',
        platform_commission: 0,
        net_amount: 0,
      });

      if (error) throw error;

      toast.success(`Added ${quantity.toLocaleString()} vote(s) to ${selectedContestant.name}`);
      setAddVotesOpen(false);
      queryClient.invalidateQueries({ queryKey: ['admin-contest-detail', id] });
      queryClient.invalidateQueries({ queryKey: ['admin-contest-contestants', id] });
      queryClient.invalidateQueries({ queryKey: ['admin-contest-recent-votes', id] });
      queryClient.invalidateQueries({ queryKey: ['admin-all-contests'] });
    } catch (error) {
      console.error('Error adding votes:', error);
      toast.error('Failed to add votes');
    } finally {
      setAddingVotes(false);
    }
  };

  const formatCurrency = (amount: number, currency: string = 'NGN') => {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: currency,
      minimumFractionDigits: 0
    }).format(amount);
  };

  const getStatusBadge = () => {
    if (!contest) return null;
    const now = new Date();
    const startDate = new Date(contest.start_date);
    const endDate = new Date(contest.end_date);

    if (!contest.is_active) {
      return <Badge variant="secondary">Paused</Badge>;
    }
    if (now < startDate) {
      return <Badge variant="outline">Upcoming</Badge>;
    }
    if (now > endDate) {
      return <Badge variant="secondary">Ended</Badge>;
    }
    return <Badge className="bg-green-500">Active</Badge>;
  };

  if (contestLoading) {
    return (
      <AdminLayout>
        <div className="space-y-6">
          <Skeleton className="h-8 w-64" />
          <div className="grid gap-4 md:grid-cols-4">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="h-24" />
            ))}
          </div>
          <Skeleton className="h-64" />
        </div>
      </AdminLayout>
    );
  }

  if (!contest) {
    return (
      <AdminLayout>
        <div className="text-center py-12">
          <h2 className="text-xl font-semibold">Contest not found</h2>
          <Button asChild className="mt-4">
            <Link to="/admin/contests">Back to Contests</Link>
          </Button>
        </div>
      </AdminLayout>
    );
  }

  const totalRevenue = (contest.total_votes || 0) * (contest.vote_price || 0);

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" asChild>
              <Link to="/admin/contests">
                <ArrowLeft className="h-4 w-4" />
              </Link>
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold">{contest.title}</h1>
                {getStatusBadge()}
              </div>
              <p className="text-muted-foreground">{contest.category}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link to={`/contests/${contest.id}`}>
                <Eye className="mr-2 h-4 w-4" />
                View Public Page
              </Link>
            </Button>
            <Button variant="outline" onClick={() => setContestQrOpen(true)}>
              <QrCode className="mr-2 h-4 w-4" />
              QR Code
            </Button>
            <Button variant="outline" onClick={() => setEditDialogOpen(true)}>
              <Pencil className="mr-2 h-4 w-4" />
              Edit Details
            </Button>
            <Button
              variant="outline"
              onClick={toggleRecordVotesAfterPayment}
              disabled={togglingRecordVotes}
              title={
                (contest.record_votes_after_payment ?? true)
                  ? 'Payments currently add votes. Click to turn OFF auto-recording.'
                  : 'Payments currently do NOT add votes. Click to turn ON auto-recording.'
              }
            >
              {(contest.record_votes_after_payment ?? true) ? (
                <>
                  <CheckCircle2 className="mr-2 h-4 w-4 text-green-600" />
                  Record Votes: ON
                </>
              ) : (
                <>
                  <Ban className="mr-2 h-4 w-4 text-amber-600" />
                  Record Votes: OFF
                </>
              )}
            </Button>
            <Button
              variant="outline"
              onClick={toggleExcludeVotesFromTotals}
              disabled={togglingExcludeFromTotals}
              title={
                (contest.exclude_votes_from_totals ?? false)
                  ? 'Votes currently credit contestants only (not total votes, revenue, or net revenue). Click to count them normally.'
                  : 'Votes currently count toward total votes, revenue, and net revenue. Click to credit contestants only.'
              }
            >
              {(contest.exclude_votes_from_totals ?? false) ? (
                <>
                  <Ban className="mr-2 h-4 w-4 text-amber-600" />
                  Contestant Only: ON
                </>
              ) : (
                <>
                  <CheckCircle2 className="mr-2 h-4 w-4 text-green-600" />
                  Contestant Only: OFF
                </>
              )}
            </Button>
            <Button 
              variant={contest.is_active ? "destructive" : "default"}
              onClick={toggleContestStatus}
            >
              {contest.is_active ? (
                <>
                  <Pause className="mr-2 h-4 w-4" />
                  Pause Contest
                </>
              ) : (
                <>
                  <Play className="mr-2 h-4 w-4" />
                  Activate Contest
                </>
              )}
            </Button>
          </div>
          
          <EditContestDialog
            open={editDialogOpen}
            onOpenChange={setEditDialogOpen}
            contest={contest}
          />

          <Dialog open={addVotesOpen} onOpenChange={setAddVotesOpen}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Add Votes</DialogTitle>
                <DialogDescription>
                  Manually add votes for {selectedContestant?.name || 'this contestant'}.
                  These do not create a payment.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-2">
                <div className="space-y-2">
                  <Label htmlFor="admin-vote-quantity">Quantity</Label>
                  <Input
                    id="admin-vote-quantity"
                    type="number"
                    min={1}
                    step={1}
                    value={voteQuantity}
                    onChange={(e) => setVoteQuantity(e.target.value)}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setAddVotesOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleAddVotes} disabled={addingVotes}>
                  {addingVotes ? 'Adding...' : 'Add Votes'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        {/* Stats Cards */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2">
                <Vote className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">Total Votes</span>
              </div>
              <div className="text-2xl font-bold mt-1">
                {getContestDisplayVotes(contest.total_votes, contest as any).toLocaleString()}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">Contestants</span>
              </div>
              <div className="text-2xl font-bold mt-1">
                {contestants?.length || 0}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2">
                <DollarSign className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">Revenue</span>
              </div>
              <div className="text-2xl font-bold mt-1">
                {formatCurrency(totalRevenue, contest.vote_currency)}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">Duration</span>
              </div>
              <div className="text-sm font-medium mt-1">
                {format(new Date(contest.start_date), 'MMM d')} - {format(new Date(contest.end_date), 'MMM d, yyyy')}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Contest Details & Organization */}
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Contest Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {contest.image_url && (
                <img 
                  src={contest.image_url} 
                  alt={contest.title}
                  className="w-full h-48 object-cover rounded-lg"
                />
              )}
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Vote Price</span>
                  <span className="font-medium">{formatCurrency(contest.vote_price, contest.vote_currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Commission Rate</span>
                  <span className="font-medium">
                    {contest.commission_rate !== null ? (
                      <Badge className="bg-primary">{contest.commission_rate}% (Custom)</Badge>
                    ) : (
                      <Badge variant="secondary">Default</Badge>
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Featured</span>
                  <Badge variant={contest.is_featured ? "default" : "secondary"}>
                    {contest.is_featured ? "Yes" : "No"}
                  </Badge>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Record Votes After Payment</span>
                  <Badge variant={(contest.record_votes_after_payment ?? true) ? "default" : "secondary"}>
                    {(contest.record_votes_after_payment ?? true) ? "ON" : "OFF"}
                  </Badge>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Contestant-Only Votes</span>
                  <Badge variant={(contest.exclude_votes_from_totals ?? false) ? "default" : "secondary"}>
                    {(contest.exclude_votes_from_totals ?? false) ? "ON" : "OFF"}
                  </Badge>
                </div>
                {contest.custom_slug && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Custom URL</span>
                    <span className="font-mono text-sm">/c/{contest.custom_slug}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Created</span>
                  <span>{format(new Date(contest.created_at), 'MMM d, yyyy')}</span>
                </div>
              </div>
              {contest.description && (
                <div>
                  <h4 className="text-sm font-medium mb-1">Description</h4>
                  <p className="text-sm text-muted-foreground">{contest.description}</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="h-4 w-4" />
                Organization
              </CardTitle>
            </CardHeader>
            <CardContent>
              {organization ? (
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Name</span>
                    <span className="font-medium">{organization.full_name || 'N/A'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Email</span>
                    <span>{organization.email || 'N/A'}</span>
                  </div>
                </div>
              ) : (
                <p className="text-muted-foreground">No organization data</p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Contestants Leaderboard */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Trophy className="h-4 w-4" />
              Contestants Leaderboard
            </CardTitle>
            <CardDescription>Top performers in this contest</CardDescription>
          </CardHeader>
          <CardContent>
            {contestantsLoading ? (
              <Skeleton className="h-48" />
            ) : contestants && contestants.length > 0 ? (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Rank</TableHead>
                      <TableHead>Contestant</TableHead>
                      <TableHead>Votes</TableHead>
                      <TableHead>Revenue</TableHead>
                      <TableHead>% of Total</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {contestants.map((contestant, index) => (
                      <TableRow key={contestant.id}>
                        <TableCell>
                          <Badge variant={index < 3 ? "default" : "secondary"}>
                            #{index + 1}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            {contestant.photo_url && (
                              <img 
                                src={contestant.photo_url} 
                                alt={contestant.name}
                                className="h-8 w-8 rounded-full object-cover"
                              />
                            )}
                            <span className="font-medium">{contestant.name}</span>
                          </div>
                        </TableCell>
                        <TableCell>{contestant.vote_count.toLocaleString()}</TableCell>
                        <TableCell>
                          {formatCurrency(contestant.vote_count * (contest.vote_price || 0), contest.vote_currency)}
                        </TableCell>
                        <TableCell>
                          {(() => {
                            const sumVotes = contestants?.reduce((s: number, c: any) => s + (c.vote_count || 0), 0) || 0;
                            return sumVotes > 0 ? ((contestant.vote_count / sumVotes) * 100).toFixed(1) : 0;
                          })()}%
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openAddVotes({ id: contestant.id, name: contestant.name })}
                          >
                            <Plus className="mr-1 h-3.5 w-3.5" />
                            Add Votes
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="text-muted-foreground text-center py-4">No contestants yet</p>
            )}
          </CardContent>
        </Card>

        {/* Recent Votes */}
        <Card>
          <CardHeader>
            <CardTitle>Recent Votes</CardTitle>
            <CardDescription>Last 10 votes for this contest</CardDescription>
          </CardHeader>
          <CardContent>
            {recentVotes && recentVotes.length > 0 ? (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Contestant</TableHead>
                      <TableHead>Quantity</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Payment Method</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {recentVotes.map((vote) => (
                      <TableRow key={vote.id}>
                        <TableCell>
                          {format(new Date(vote.created_at), 'MMM d, h:mm a')}
                        </TableCell>
                        <TableCell>{vote.contestants?.name || 'Unknown'}</TableCell>
                        <TableCell>{vote.quantity}</TableCell>
                        <TableCell>{formatCurrency((vote.quantity || 0) * (contest.vote_price || 0), contest.vote_currency)}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{vote.payment_method}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="text-muted-foreground text-center py-4">No votes yet</p>
            )}
          </CardContent>
        </Card>
      </div>

      {contest && (
        <ContestQRDialog
          open={contestQrOpen}
          onOpenChange={setContestQrOpen}
          contestId={contest.id}
          contestTitle={contest.title}
          customSlug={contest.custom_slug || null}
        />
      )}
    </AdminLayout>
  );
};

export default AdminContestDetail;
