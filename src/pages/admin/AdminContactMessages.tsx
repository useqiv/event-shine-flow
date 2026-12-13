import React, { useMemo, useState } from 'react';
import AdminLayout from '@/components/layout/AdminLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  useContactMessages,
  useReplyToContactMessage,
  useUpdateContactMessageStatus,
} from '@/hooks/useAdminData';
import { Archive, Inbox, Loader2, Mail, Reply, Search } from 'lucide-react';
import { format } from 'date-fns';
import { Skeleton } from '@/components/ui/skeleton';

type ContactStatus = 'new' | 'replied' | 'archived';

const statusBadge = (status: string) => {
  if (status === 'new') return <Badge className="bg-orange-500 hover:bg-orange-500">New</Badge>;
  if (status === 'replied') return <Badge variant="secondary">Replied</Badge>;
  return <Badge variant="outline">Archived</Badge>;
};

const AdminContactMessages: React.FC = () => {
  const { data: messages, isLoading, isError, error, refetch } = useContactMessages();
  const replyMutation = useReplyToContactMessage();
  const updateStatus = useUpdateContactMessageStatus();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyOpen, setReplyOpen] = useState(false);
  const [replySubject, setReplySubject] = useState('');
  const [replyBody, setReplyBody] = useState('');

  const selected = messages?.find((m) => m.id === selectedId) || null;

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return messages || [];
    return (messages || []).filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.subject.toLowerCase().includes(q) ||
        m.message.toLowerCase().includes(q),
    );
  }, [messages, searchQuery]);

  const byStatus = (status: ContactStatus) => filtered.filter((m) => m.status === status);

  const openReply = (messageId: string) => {
    const msg = messages?.find((m) => m.id === messageId);
    if (!msg) return;
    setSelectedId(messageId);
    setReplySubject(msg.subject.startsWith('Re:') ? msg.subject : `Re: ${msg.subject}`);
    setReplyBody('');
    setReplyOpen(true);
  };

  const handleSendReply = async () => {
    if (!selected) return;
    try {
      await replyMutation.mutateAsync({
        contactMessageId: selected.id,
        subject: replySubject.trim(),
        body: replyBody.trim(),
      });
      setReplyOpen(false);
      setReplyBody('');
    } catch {
      // Toast handled by mutation
    }
  };

  const MessageList = ({ items }: { items: NonNullable<typeof messages> }) => (
    <div className="space-y-3">
      {items.map((msg) => (
        <Card
          key={msg.id}
          className={`cursor-pointer transition-colors ${selectedId === msg.id ? 'border-primary' : 'hover:bg-muted/40'}`}
          onClick={() => setSelectedId(msg.id)}
        >
          <CardContent className="p-4 space-y-2">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium truncate">{msg.subject}</p>
                <p className="text-sm text-muted-foreground truncate">
                  {msg.name} · {msg.email}
                </p>
              </div>
              {statusBadge(msg.status)}
            </div>
            <p className="text-sm text-muted-foreground line-clamp-2">{msg.message}</p>
            <p className="text-xs text-muted-foreground">
              {format(new Date(msg.created_at), 'MMM d, yyyy · h:mm a')}
            </p>
          </CardContent>
        </Card>
      ))}
      {items.length === 0 && (
        <div className="text-center text-muted-foreground py-12 space-y-1">
          <p>No messages in this tab</p>
          <p className="text-xs">New contact form submissions appear here automatically.</p>
        </div>
      )}
    </div>
  );

  if (isLoading) {
    return (
      <AdminLayout>
        <div className="space-y-6">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-64 w-full" />
        </div>
      </AdminLayout>
    );
  }

  if (isError) {
    return (
      <AdminLayout>
        <div className="space-y-4">
          <h1 className="text-xl sm:text-2xl font-bold">Contact Messages</h1>
          <Card>
            <CardContent className="py-10 text-center space-y-3">
              <p className="text-muted-foreground">
                Failed to load contact messages
                {error instanceof Error ? `: ${error.message}` : '.'}
              </p>
              <Button variant="outline" onClick={() => refetch()}>
                Try again
              </Button>
            </CardContent>
          </Card>
        </div>
      </AdminLayout>
    );
  }

  const newCount = (messages || []).filter((m) => m.status === 'new').length;
  const repliedCount = (messages || []).filter((m) => m.status === 'replied').length;
  const archivedCount = (messages || []).filter((m) => m.status === 'archived').length;

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">Contact Messages</h1>
          <p className="text-muted-foreground text-sm sm:text-base">
            Review contact form submissions and reply by email
          </p>
        </div>

        <div className="grid gap-3 sm:gap-4 grid-cols-3">
          <Card>
            <CardContent className="p-3 sm:p-4">
              <div className="flex items-center gap-2">
                <Inbox className="h-4 w-4 sm:h-5 sm:w-5 text-orange-500" />
                <div>
                  <div className="text-xl sm:text-2xl font-bold">{newCount}</div>
                  <p className="text-xs text-muted-foreground">New</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3 sm:p-4">
              <div className="flex items-center gap-2">
                <Reply className="h-4 w-4 sm:h-5 sm:w-5 text-green-500" />
                <div>
                  <div className="text-xl sm:text-2xl font-bold">{repliedCount}</div>
                  <p className="text-xs text-muted-foreground">Replied</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3 sm:p-4">
              <div className="flex items-center gap-2">
                <Archive className="h-4 w-4 sm:h-5 sm:w-5 text-muted-foreground" />
                <div>
                  <div className="text-xl sm:text-2xl font-bold">{archivedCount}</div>
                  <p className="text-xs text-muted-foreground">Archived</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Search by name, email, or subject..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Inbox</CardTitle>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue="new">
                <TabsList>
                  <TabsTrigger value="new">New ({byStatus('new').length})</TabsTrigger>
                  <TabsTrigger value="replied">Replied ({byStatus('replied').length})</TabsTrigger>
                  <TabsTrigger value="archived">Archived ({byStatus('archived').length})</TabsTrigger>
                </TabsList>
                <TabsContent value="new" className="mt-4">
                  <MessageList items={byStatus('new')} />
                </TabsContent>
                <TabsContent value="replied" className="mt-4">
                  <MessageList items={byStatus('replied')} />
                </TabsContent>
                <TabsContent value="archived" className="mt-4">
                  <MessageList items={byStatus('archived')} />
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Message details</CardTitle>
            </CardHeader>
            <CardContent>
              {!selected ? (
                <div className="text-center text-muted-foreground py-16">
                  Select a message to view details and reply
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold">{selected.subject}</h2>
                      <p className="text-sm text-muted-foreground">
                        From {selected.name} &lt;{selected.email}&gt;
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {format(new Date(selected.created_at), 'MMM d, yyyy · h:mm a')}
                      </p>
                    </div>
                    {statusBadge(selected.status)}
                  </div>

                  <div className="rounded-lg border bg-muted/40 p-4 whitespace-pre-wrap text-sm leading-relaxed">
                    {selected.message}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button onClick={() => openReply(selected.id)}>
                      <Mail className="h-4 w-4 mr-2" />
                      Reply by email
                    </Button>
                    {selected.status !== 'archived' ? (
                      <Button
                        variant="outline"
                        disabled={updateStatus.isPending}
                        onClick={() =>
                          updateStatus.mutate({ messageId: selected.id, status: 'archived' })
                        }
                      >
                        <Archive className="h-4 w-4 mr-2" />
                        Archive
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        disabled={updateStatus.isPending}
                        onClick={() =>
                          updateStatus.mutate({
                            messageId: selected.id,
                            status: selected.replies.length > 0 ? 'replied' : 'new',
                          })
                        }
                      >
                        Unarchive
                      </Button>
                    )}
                  </div>

                  {selected.replies.length > 0 && (
                    <div className="space-y-3 pt-2 border-t">
                      <h3 className="text-sm font-medium">Previous replies</h3>
                      {selected.replies.map((reply) => (
                        <div key={reply.id} className="rounded-lg border p-3 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium">{reply.subject}</p>
                            <p className="text-xs text-muted-foreground">
                              {format(new Date(reply.created_at), 'MMM d, yyyy · h:mm a')}
                            </p>
                          </div>
                          <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                            {reply.body}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog
        open={replyOpen}
        onOpenChange={(open) => {
          if (!replyMutation.isPending) setReplyOpen(open);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Reply className="h-5 w-5" />
              Reply to {selected?.name}
            </DialogTitle>
            <DialogDescription>
              Sends an email to <strong>{selected?.email}</strong> via ZeptoMail.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="reply-subject">Subject</Label>
              <Input
                id="reply-subject"
                value={replySubject}
                onChange={(e) => setReplySubject(e.target.value)}
                maxLength={200}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="reply-body">Message</Label>
              <Textarea
                id="reply-body"
                placeholder="Write your reply..."
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                rows={8}
                maxLength={10000}
              />
              <p className="text-xs text-muted-foreground">{replyBody.length} / 10,000</p>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setReplyOpen(false)}
              disabled={replyMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              onClick={handleSendReply}
              disabled={
                replyMutation.isPending ||
                !replySubject.trim() ||
                !replyBody.trim()
              }
            >
              {replyMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Mail className="h-4 w-4 mr-2" />
                  Send reply
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
};

export default AdminContactMessages;
