import React, { useEffect, useMemo, useState } from 'react';
import AdminLayout from '@/components/layout/AdminLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
  const [replySubject, setReplySubject] = useState('');
  const [replyBody, setReplyBody] = useState('');
  const [activeTab, setActiveTab] = useState<ContactStatus>('new');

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

  // Prefer selecting a message so the reply composer is visible immediately
  useEffect(() => {
    if (!messages || messages.length === 0) {
      setSelectedId(null);
      return;
    }
    if (selectedId && messages.some((m) => m.id === selectedId)) return;

    const preferred =
      messages.find((m) => m.status === 'new') ||
      messages.find((m) => m.status === 'replied') ||
      messages[0];
    setSelectedId(preferred.id);
    setActiveTab(preferred.status);
  }, [messages, selectedId]);

  useEffect(() => {
    if (!selected) {
      setReplySubject('');
      setReplyBody('');
      return;
    }
    setReplySubject(selected.subject.startsWith('Re:') ? selected.subject : `Re: ${selected.subject}`);
    setReplyBody('');
  }, [selected?.id]);

  const selectMessage = (messageId: string) => {
    const msg = messages?.find((m) => m.id === messageId);
    if (!msg) return;
    setSelectedId(messageId);
    setActiveTab(msg.status);
  };

  const handleSendReply = async () => {
    if (!selected) return;
    try {
      await replyMutation.mutateAsync({
        contactMessageId: selected.id,
        subject: replySubject.trim(),
        body: replyBody.trim(),
      });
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
          className={`cursor-pointer transition-colors ${selectedId === msg.id ? 'border-primary bg-primary/5' : 'hover:bg-muted/40'}`}
          onClick={() => selectMessage(msg.id)}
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
            <div className="flex items-center justify-between gap-2 pt-1">
              <p className="text-xs text-muted-foreground">
                {format(new Date(msg.created_at), 'MMM d, yyyy · h:mm a')}
              </p>
              <Button
                size="sm"
                variant={selectedId === msg.id ? 'default' : 'outline'}
                onClick={(e) => {
                  e.stopPropagation();
                  selectMessage(msg.id);
                }}
              >
                <Reply className="h-3.5 w-3.5 mr-1" />
                Reply
              </Button>
            </div>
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
  const totalCount = messages?.length || 0;

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">Contact Messages</h1>
          <p className="text-muted-foreground text-sm sm:text-base">
            Select a message on the left, then write your reply in the box on the right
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

        {totalCount === 0 && (
          <Card className="border-dashed">
            <CardContent className="py-8 text-center space-y-2">
              <Mail className="h-8 w-8 mx-auto text-muted-foreground" />
              <p className="font-medium">No contact messages yet</p>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                When someone submits the contact form on the website, it shows up here.
                Open a message and use the reply box to email them back.
              </p>
            </CardContent>
          </Card>
        )}

        {totalCount > 0 && (
          <>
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
                  <CardDescription>Click a message or its Reply button</CardDescription>
                </CardHeader>
                <CardContent>
                  <Tabs
                    value={activeTab}
                    onValueChange={(v) => setActiveTab(v as ContactStatus)}
                  >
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
                  <CardTitle className="flex items-center gap-2">
                    <Reply className="h-5 w-5" />
                    Read & reply
                  </CardTitle>
                  <CardDescription>
                    {selected
                      ? `Replying to ${selected.email}`
                      : 'Choose a message from the inbox'}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {!selected ? (
                    <div className="text-center text-muted-foreground py-16">
                      Select a message to view details and write a reply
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

                      <div className="rounded-xl border-2 border-primary/30 bg-primary/5 p-4 space-y-4">
                        <div>
                          <h3 className="font-semibold flex items-center gap-2">
                            <Mail className="h-4 w-4" />
                            Write your reply
                          </h3>
                          <p className="text-xs text-muted-foreground mt-1">
                            This email will be sent to <strong>{selected.email}</strong>
                          </p>
                        </div>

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
                            placeholder="Type your reply here..."
                            value={replyBody}
                            onChange={(e) => setReplyBody(e.target.value)}
                            rows={8}
                            maxLength={10000}
                            className="bg-background"
                          />
                          <p className="text-xs text-muted-foreground">{replyBody.length} / 10,000</p>
                        </div>

                        <Button
                          className="w-full sm:w-auto"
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
                              Send reply email
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
};

export default AdminContactMessages;
