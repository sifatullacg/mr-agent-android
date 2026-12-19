import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  FilePlus2,
  FileText,
  Mail,
  RefreshCw,
  Send,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  DocDetail,
  DriveDocSummary,
  GmailMessageSummary,
  WorkspaceAuthError,
  appendTextToGoogleDoc,
  createGoogleDoc,
  getGoogleDoc,
  listGmailMessages,
  listGoogleDocs,
  sendGmailMessage,
  trashGmailMessage,
  trashGoogleDoc,
} from '../lib/workspaceApi';
import { VoiceLanguageCode } from '../types/dispatch';
import { getVoiceLanguage } from '../utils/voiceEngine';
import { GoogleSignInButton } from './GoogleSignInButton';

interface PendingConfirmAction {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
}

interface WorkspaceHubPanelProps {
  user: User | null;
  accessToken: string | null;
  isSigningIn: boolean;
  authError: string | null;
  voiceLanguage: VoiceLanguageCode;
  latestTaskPrompt: string;
  onSignIn: () => void;
  onTokenExpired: () => void;
  onSendToTask: (text: string) => void;
  onReadAloud: (text: string) => void;
  onNotify: (msg: string, tone?: 'ok' | 'warn' | 'err') => void;
}

export function WorkspaceHubPanel({
  user,
  accessToken,
  isSigningIn,
  authError,
  voiceLanguage,
  latestTaskPrompt,
  onSignIn,
  onTokenExpired,
  onSendToTask,
  onReadAloud,
  onNotify,
}: WorkspaceHubPanelProps) {
  const [activeTab, setActiveTab] = useState<'docs' | 'gmail'>('docs');
  const [docs, setDocs] = useState<DriveDocSummary[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<DocDetail | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocBody, setNewDocBody] = useState('');
  const [appendText, setAppendText] = useState('');
  const [creatingDoc, setCreatingDoc] = useState(false);

  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [gmailLoading, setGmailLoading] = useState(false);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [selectedMsg, setSelectedMsg] = useState<GmailMessageSummary | null>(null);
  const [mailTo, setMailTo] = useState('');
  const [mailSubject, setMailSubject] = useState('');
  const [mailBody, setMailBody] = useState('');
  const [sendingMail, setSendingMail] = useState(false);

  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const langMeta = getVoiceLanguage(voiceLanguage);

  const fetchDocs = useCallback(async () => {
    if (!accessToken) return;
    setDocsLoading(true);
    setDocsError(null);
    try {
      const list = await listGoogleDocs(accessToken, 15);
      setDocs(list);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        onTokenExpired();
        setDocsError('Session expired. Sign in again to access Google Docs.');
      } else {
        setDocsError(err instanceof Error ? err.message : 'Unable to load Google Docs.');
      }
    } finally {
      setDocsLoading(false);
    }
  }, [accessToken, onTokenExpired]);

  const fetchGmail = useCallback(async () => {
    if (!accessToken) return;
    setGmailLoading(true);
    setGmailError(null);
    try {
      const list = await listGmailMessages(accessToken, 12);
      setMessages(list);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        onTokenExpired();
        setGmailError('Session expired. Sign in again to access Gmail.');
      } else {
        setGmailError(err instanceof Error ? err.message : 'Unable to load Gmail inbox.');
      }
    } finally {
      setGmailLoading(false);
    }
  }, [accessToken, onTokenExpired]);

  useEffect(() => {
    if (!accessToken) {
      setDocs([]);
      setSelectedDoc(null);
      setMessages([]);
      setSelectedMsg(null);
      return;
    }
    void fetchDocs();
    void fetchGmail();
  }, [accessToken, fetchDocs, fetchGmail]);

  const handleOpenDoc = async (docId: string) => {
    if (!accessToken) return;
    setDocLoading(true);
    setDocsError(null);
    try {
      const detail = await getGoogleDoc(accessToken, docId);
      setSelectedDoc(detail);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        onTokenExpired();
      }
      setDocsError(err instanceof Error ? err.message : 'Failed to open document.');
    } finally {
      setDocLoading(false);
    }
  };

  const handleCreateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !newDocTitle.trim()) return;
    setCreatingDoc(true);
    setDocsError(null);
    try {
      const created = await createGoogleDoc(accessToken, newDocTitle, newDocBody);
      setSelectedDoc(created);
      setNewDocTitle('');
      setNewDocBody('');
      onNotify(`Created Google Doc: ${created.title}`);
      await fetchDocs();
    } catch (err) {
      if (err instanceof WorkspaceAuthError) onTokenExpired();
      setDocsError(err instanceof Error ? err.message : 'Failed to create document.');
    } finally {
      setCreatingDoc(false);
    }
  };

  const runConfirmedAction = async () => {
    if (!confirmAction) return;
    setConfirmBusy(true);
    try {
      await confirmAction.onConfirm();
      setConfirmAction(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const requestAppendDoc = () => {
    if (!accessToken || !selectedDoc || !appendText.trim()) return;
    const textCopy = appendText.trim();
    const docCopy = selectedDoc;
    setConfirmAction({
      title: `Append text to "${docCopy.title}"?`,
      description: `This will insert ${textCopy.length} character(s) at the end of your Google Doc.`,
      confirmLabel: 'Confirm & Append',
      onConfirm: async () => {
        try {
          await appendTextToGoogleDoc(accessToken, docCopy.documentId, textCopy, docCopy.endIndex);
          const refreshed = await getGoogleDoc(accessToken, docCopy.documentId);
          setSelectedDoc(refreshed);
          setAppendText('');
          onNotify(`Updated Google Doc: ${docCopy.title}`);
        } catch (err) {
          if (err instanceof WorkspaceAuthError) onTokenExpired();
          onNotify(err instanceof Error ? err.message : 'Append failed', 'err');
        }
      },
    });
  };

  const requestTrashDoc = (docItem: DriveDocSummary | DocDetail) => {
    if (!accessToken) return;
    const docId = 'id' in docItem ? docItem.id : docItem.documentId;
    const title = 'name' in docItem ? docItem.name : docItem.title;
    setConfirmAction({
      title: `Move "${title}" to Drive Trash?`,
      description: 'The document will be moved to your Google Drive Trash. You can restore it from Drive later.',
      confirmLabel: 'Move to Trash',
      danger: true,
      onConfirm: async () => {
        try {
          await trashGoogleDoc(accessToken, docId);
          if (selectedDoc?.documentId === docId) setSelectedDoc(null);
          onNotify(`Moved "${title}" to Trash`, 'warn');
          await fetchDocs();
        } catch (err) {
          if (err instanceof WorkspaceAuthError) onTokenExpired();
          onNotify(err instanceof Error ? err.message : 'Trash failed', 'err');
        }
      },
    });
  };

  const requestSendEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !mailTo.trim() || !mailSubject.trim() || !mailBody.trim()) return;
    const to = mailTo.trim();
    const subject = mailSubject.trim();
    const body = mailBody.trim();
    setConfirmAction({
      title: `Send email to ${to}?`,
      description: `Subject: "${subject}". This message will be sent immediately from ${user?.email || 'your Gmail account'}.`,
      confirmLabel: 'Confirm & Send Email',
      onConfirm: async () => {
        setSendingMail(true);
        try {
          await sendGmailMessage(accessToken, to, subject, body);
          setMailTo('');
          setMailSubject('');
          setMailBody('');
          onNotify(`Email sent to ${to}`);
          await fetchGmail();
        } catch (err) {
          if (err instanceof WorkspaceAuthError) onTokenExpired();
          onNotify(err instanceof Error ? err.message : 'Failed to send email', 'err');
        } finally {
          setSendingMail(false);
        }
      },
    });
  };

  const requestTrashEmail = (msg: GmailMessageSummary) => {
    if (!accessToken) return;
    setConfirmAction({
      title: `Move email to Trash?`,
      description: `"${msg.subject}" from ${msg.from} will be moved to your Gmail Trash.`,
      confirmLabel: 'Move to Trash',
      danger: true,
      onConfirm: async () => {
        try {
          await trashGmailMessage(accessToken, msg.id);
          if (selectedMsg?.id === msg.id) setSelectedMsg(null);
          onNotify('Email moved to Trash', 'warn');
          await fetchGmail();
        } catch (err) {
          if (err instanceof WorkspaceAuthError) onTokenExpired();
          onNotify(err instanceof Error ? err.message : 'Trash failed', 'err');
        }
      },
    });
  };

  return (
    <section className="rounded-xl border border-tactical-border bg-tactical-card p-5 shadow-lg shadow-black/30 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-tactical-cyan/15 border border-tactical-cyan/35 flex items-center justify-center text-tactical-cyan shrink-0">
            <FileText className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="font-mono text-xs uppercase tracking-widest text-tactical-cyan">
              Google Docs &amp; Gmail
            </h2>
            <p className="text-xs text-tactical-muted font-mono truncate">
              {accessToken && user
                ? `Connected as ${user.email}`
                : 'Live reports, briefings, and inbox access with your permission'}
            </p>
          </div>
        </div>

        {accessToken && (
          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex rounded-lg border border-tactical-border bg-tactical-surface p-0.5">
              <button
                type="button"
                onClick={() => setActiveTab('docs')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-mono transition ${
                  activeTab === 'docs'
                    ? 'bg-tactical-accent text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Docs ({docs.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('gmail')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-mono transition ${
                  activeTab === 'gmail'
                    ? 'bg-tactical-accent text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Gmail ({messages.length})</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => void (activeTab === 'docs' ? fetchDocs() : fetchGmail())}
              disabled={docsLoading || gmailLoading}
              className="p-1.5 rounded-lg border border-tactical-border bg-tactical-surface text-tactical-cyan hover:bg-tactical-elevated transition disabled:opacity-50"
              title="Refresh Workspace data"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${docsLoading || gmailLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        )}
      </div>

      {/* Signed-out / expired token connect gate (no mocked Workspace data) */}
      {!accessToken ? (
        <div className="rounded-xl border border-tactical-border bg-tactical-surface/80 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-xl">
            <h3 className="text-sm font-semibold text-white">
              {user ? 'Reconnect Google Workspace' : 'Connect Google Docs & Gmail'}
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              {user
                ? 'Your temporary access token is cleared on reload. Sign in again to read, create, and update your Google Docs and send or review Gmail messages.'
                : 'Sign in with Google to browse and create live Google Docs briefings, read your Gmail inbox, and send multilingual alerts or task reports directly from Mr AGENT.'}
            </p>
            {authError && (
              <p className="text-xs font-mono text-rose-300 pt-1">{authError}</p>
            )}
          </div>
          <GoogleSignInButton
            onClick={onSignIn}
            disabled={isSigningIn}
            label={isSigningIn ? 'Connecting...' : user ? 'Reconnect Google' : 'Sign in with Google'}
          />
        </div>
      ) : activeTab === 'docs' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Doc list + Create */}
          <div className="lg:col-span-5 space-y-3">
            <form
              onSubmit={(e) => void handleCreateDoc(e)}
              className="rounded-lg border border-tactical-border bg-tactical-surface p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono uppercase tracking-wider text-tactical-accent">
                  New Google Doc
                </span>
                {latestTaskPrompt.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setNewDocTitle(`Mr AGENT Report ${new Date().toLocaleDateString()}`);
                      setNewDocBody(latestTaskPrompt);
                    }}
                    className="text-[10px] font-mono text-tactical-cyan hover:underline"
                  >
                    Use task prompt
                  </button>
                )}
              </div>
              <input
                type="text"
                value={newDocTitle}
                onChange={(e) => setNewDocTitle(e.target.value)}
                placeholder="Document title..."
                className="w-full rounded-lg border border-tactical-border bg-tactical-card px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-tactical-accent"
              />
              <textarea
                rows={2}
                dir={langMeta.dir}
                value={newDocBody}
                onChange={(e) => setNewDocBody(e.target.value)}
                placeholder="Optional initial notes..."
                className="w-full rounded-lg border border-tactical-border bg-tactical-card px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-tactical-accent resize-none"
              />
              <button
                type="submit"
                disabled={creatingDoc || !newDocTitle.trim()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-tactical-accent hover:bg-emerald-400 text-slate-950 font-mono text-xs font-semibold transition disabled:opacity-50"
              >
                <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{creatingDoc ? 'Creating...' : 'Create Doc'}</span>
              </button>
            </form>

            {docsError && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-mono text-rose-200">
                {docsError}
              </div>
            )}

            <div className="rounded-lg border border-tactical-border bg-tactical-surface divide-y divide-tactical-border max-h-72 overflow-y-auto">
              {docsLoading ? (
                <div className="p-4 space-y-2.5 animate-pulse">
                  <div className="h-4 bg-tactical-elevated rounded w-3/4" />
                  <div className="h-4 bg-tactical-elevated rounded w-1/2" />
                  <div className="h-4 bg-tactical-elevated rounded w-5/6" />
                </div>
              ) : docs.length === 0 ? (
                <div className="p-4 text-xs font-mono text-tactical-muted">
                  No Google Docs found in your Drive.
                </div>
              ) : (
                docs.map((item) => {
                  const selected = selectedDoc?.documentId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`p-3 flex items-center justify-between gap-2 transition ${
                        selected ? 'bg-tactical-elevated' : 'hover:bg-tactical-card/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void handleOpenDoc(item.id)}
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="text-xs font-medium text-white truncate">{item.name}</div>
                        <div className="text-[10px] font-mono text-tactical-muted mt-0.5 tabular-nums">
                          {new Date(item.modifiedTime).toLocaleString()}
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        {item.webViewLink && (
                          <a
                            href={item.webViewLink}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded text-slate-400 hover:text-tactical-cyan"
                            title="Open in Google Docs"
                          >
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => requestTrashDoc(item)}
                          className="p-1.5 rounded text-slate-400 hover:text-rose-300"
                          title="Move to Trash"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Selected Doc reader + append */}
          <div className="lg:col-span-7 rounded-lg border border-tactical-border bg-tactical-surface p-4 space-y-3 min-h-[260px]">
            {docLoading ? (
              <div className="space-y-2 animate-pulse">
                <div className="h-5 bg-tactical-elevated rounded w-1/2" />
                <div className="h-3 bg-tactical-elevated rounded w-full" />
                <div className="h-3 bg-tactical-elevated rounded w-5/6" />
              </div>
            ) : !selectedDoc ? (
              <div className="h-full flex items-center justify-center text-xs font-mono text-tactical-muted py-12">
                Select a Google Doc on the left to read or append notes.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-tactical-border pb-2.5">
                  <h3 className="text-sm font-semibold text-white truncate">{selectedDoc.title}</h3>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onReadAloud(selectedDoc.textContent || selectedDoc.title)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-tactical-border bg-tactical-card text-[11px] font-mono text-tactical-cyan hover:border-tactical-cyan/40"
                    >
                      <Volume2 className="w-3 h-3" aria-hidden="true" />
                      <span>Read</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSendToTask(selectedDoc.textContent.slice(0, 1000) || selectedDoc.title)
                      }
                      className="px-2 py-1 rounded border border-tactical-accent/40 bg-tactical-accent/15 text-[11px] font-mono text-emerald-300 hover:bg-tactical-accent/25"
                    >
                      Send to Task
                    </button>
                  </div>
                </div>
                <pre className="text-xs text-slate-200 whitespace-pre-wrap break-words font-sans max-h-48 overflow-y-auto leading-relaxed bg-tactical-card/60 rounded-lg p-3 border border-tactical-border/60">
                  {selectedDoc.textContent.trim() || '(Empty document)'}
                </pre>
                <div className="space-y-2 pt-2 border-t border-tactical-border/70">
                  <textarea
                    rows={2}
                    dir={langMeta.dir}
                    value={appendText}
                    onChange={(e) => setAppendText(e.target.value)}
                    placeholder="Append new text to this document..."
                    className="w-full rounded-lg border border-tactical-border bg-tactical-card px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-tactical-accent resize-none"
                  />
                  <button
                    type="button"
                    disabled={!appendText.trim()}
                    onClick={requestAppendDoc}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-tactical-cyan/45 bg-tactical-cyan/15 hover:bg-tactical-cyan/25 text-xs font-mono text-tactical-cyan disabled:opacity-40 transition"
                  >
                    <span>Append to Doc</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Gmail Inbox list */}
          <div className="lg:col-span-5 space-y-3">
            {gmailError && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-mono text-rose-200">
                {gmailError}
              </div>
            )}
            <div className="rounded-lg border border-tactical-border bg-tactical-surface divide-y divide-tactical-border max-h-80 overflow-y-auto">
              {gmailLoading ? (
                <div className="p-4 space-y-2.5 animate-pulse">
                  <div className="h-4 bg-tactical-elevated rounded w-4/5" />
                  <div className="h-4 bg-tactical-elevated rounded w-2/3" />
                  <div className="h-4 bg-tactical-elevated rounded w-3/4" />
                </div>
              ) : messages.length === 0 ? (
                <div className="p-4 text-xs font-mono text-tactical-muted">
                  Your Gmail inbox is empty.
                </div>
              ) : (
                messages.map((msg) => {
                  const selected = selectedMsg?.id === msg.id;
                  return (
                    <div
                      key={msg.id}
                      className={`p-3 flex items-start justify-between gap-2 transition ${
                        selected ? 'bg-tactical-elevated' : 'hover:bg-tactical-card/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedMsg(msg)}
                        className="text-left min-w-0 flex-1 space-y-0.5"
                      >
                        <div className="flex items-center gap-1.5">
                          {msg.unread && (
                            <span className="w-1.5 h-1.5 rounded-full bg-tactical-accent shrink-0" />
                          )}
                          <span className="text-xs font-medium text-white truncate">
                            {msg.subject}
                          </span>
                        </div>
                        <div className="text-[11px] text-tactical-muted truncate">{msg.from}</div>
                        <div className="text-[11px] text-slate-400 truncate">{msg.snippet}</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => requestTrashEmail(msg)}
                        className="p-1.5 rounded text-slate-400 hover:text-rose-300 shrink-0"
                        title="Move email to Trash"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Reader + Compose */}
          <div className="lg:col-span-7 space-y-3">
            {selectedMsg && (
              <div className="rounded-lg border border-tactical-border bg-tactical-surface p-4 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-tactical-border pb-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-white truncate">{selectedMsg.subject}</h3>
                    <p className="text-[11px] font-mono text-tactical-muted truncate">
                      {selectedMsg.from}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onReadAloud(`${selectedMsg.subject}. ${selectedMsg.bodyText.slice(0, 500)}`)
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-tactical-border bg-tactical-card text-[11px] font-mono text-tactical-cyan"
                    >
                      <Volume2 className="w-3 h-3" aria-hidden="true" />
                      <span>Read</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSendToTask(`Summarize email: ${selectedMsg.subject}\n${selectedMsg.bodyText.slice(0, 800)}`)
                      }
                      className="px-2 py-1 rounded border border-tactical-accent/40 bg-tactical-accent/15 text-[11px] font-mono text-emerald-300"
                    >
                      Send to Task
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedMsg(null)}
                      aria-label="Close email preview"
                      className="p-1 rounded text-slate-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <pre className="text-xs text-slate-200 whitespace-pre-wrap break-words font-sans max-h-40 overflow-y-auto leading-relaxed">
                  {selectedMsg.bodyText}
                </pre>
              </div>
            )}

            <form
              onSubmit={requestSendEmail}
              className="rounded-lg border border-tactical-border bg-tactical-surface p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono uppercase tracking-wider text-tactical-accent">
                  Compose Email
                </span>
                {latestTaskPrompt.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setMailSubject('Mr AGENT Update');
                      setMailBody(latestTaskPrompt);
                    }}
                    className="text-[10px] font-mono text-tactical-cyan hover:underline"
                  >
                    Fill from task
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="email"
                  required
                  value={mailTo}
                  onChange={(e) => setMailTo(e.target.value)}
                  placeholder="Recipient email..."
                  className="rounded-lg border border-tactical-border bg-tactical-card px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-tactical-accent"
                />
                <input
                  type="text"
                  required
                  dir={langMeta.dir}
                  value={mailSubject}
                  onChange={(e) => setMailSubject(e.target.value)}
                  placeholder="Subject..."
                  className="rounded-lg border border-tactical-border bg-tactical-card px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-tactical-accent"
                />
              </div>
              <textarea
                rows={3}
                required
                dir={langMeta.dir}
                value={mailBody}
                onChange={(e) => setMailBody(e.target.value)}
                placeholder="Write your email message..."
                className="w-full rounded-lg border border-tactical-border bg-tactical-card px-2.5 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-tactical-accent resize-none"
              />
              <button
                type="submit"
                disabled={sendingMail || !mailTo.trim() || !mailSubject.trim() || !mailBody.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-tactical-accent hover:bg-emerald-400 text-slate-950 font-mono text-xs font-semibold transition disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{sendingMail ? 'Sending...' : 'Review & Send'}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Modal for Mutating/Destructive Workspace Actions */}
      {confirmAction && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full rounded-2xl border border-tactical-border bg-tactical-card p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  confirmAction.danger ? 'text-rose-400' : 'text-amber-300'
                }`}
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-white">{confirmAction.title}</h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {confirmAction.description}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-tactical-border">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmAction(null)}
                className="px-3.5 py-1.5 rounded-lg border border-tactical-border bg-tactical-surface text-xs font-mono text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => void runConfirmedAction()}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-semibold text-white transition disabled:opacity-60 ${
                  confirmAction.danger
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-tactical-accent hover:bg-emerald-400 text-slate-950'
                }`}
              >
                {confirmBusy ? 'Working...' : confirmAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
