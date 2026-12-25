import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Link2,
  Loader2,
  Mail,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import {
  addTeamMember,
  getTeamMembers,
  inviteTeamMember,
  removeTeamMember,
} from "@/lib/api";
import type { TeamMemberItem } from "@/types/interview";

interface TeamAccessModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const ROLE_OPTIONS = [
  { value: "recruiter", label: "Recruiter" },
  { value: "hiring_manager", label: "Hiring Manager" },
  { value: "admin", label: "Admin" },
];

function generateTempPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#";
  let out = "";
  const arr = new Uint32Array(12);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
    for (let i = 0; i < arr.length; i++) out += chars[arr[i] % chars.length];
    return out;
  }
  for (let i = 0; i < 12; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function TeamAccessModal({ open, onOpenChange }: TeamAccessModalProps) {
  const { user } = useAuth();
  const { toast } = useToast();

  const [tab, setTab] = useState<"invite" | "direct">("invite");
  const [members, setMembers] = useState<TeamMemberItem[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);

  // Invite via link / email
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState("recruiter");
  const [inviting, setInviting] = useState(false);
  const [generatedInviteLink, setGeneratedInviteLink] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  // Direct add
  const [directName, setDirectName] = useState("");
  const [directEmail, setDirectEmail] = useState("");
  const [directRole, setDirectRole] = useState("recruiter");
  const [directPassword, setDirectPassword] = useState(() => generateTempPassword());
  const [showDirectPassword, setShowDirectPassword] = useState(false);
  const [addingDirect, setAddingDirect] = useState(false);

  const [removingId, setRemovingId] = useState<string | null>(null);

  const loadMembers = useCallback(async () => {
    if (!open || !user) return;
    setLoadingMembers(true);
    try {
      const list = await getTeamMembers();
      setMembers(list || []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not fetch portal team";
      toast({ title: "Team load error", description: msg, variant: "destructive" });
    } finally {
      setLoadingMembers(false);
    }
  }, [open, user, toast]);

  useEffect(() => {
    if (open) {
      void loadMembers();
      setGeneratedInviteLink("");
    }
  }, [open, loadMembers]);

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviting(true);
    setGeneratedInviteLink("");
    try {
      const res = await inviteTeamMember({
        email: inviteEmail.trim(),
        full_name: inviteName.trim() || undefined,
        role: inviteRole,
        send_email: true,
      });
      setGeneratedInviteLink(res.invite_link);
      toast({
        title: res.email_dispatched ? "Invitation emailed!" : "Invitation link ready",
        description: res.message,
      });
      setInviteEmail("");
      setInviteName("");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create invitation";
      toast({ title: "Invite failed", description: msg, variant: "destructive" });
    } finally {
      setInviting(false);
    }
  };

  const handleDirectAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingDirect(true);
    try {
      const res = await addTeamMember({
        full_name: directName.trim(),
        email: directEmail.trim(),
        password: directPassword,
        role: directRole,
        send_email: true,
      });
      toast({
        title: "Portal member added",
        description: `${res.member.full_name || res.member.email} can now sign in with their email and password.`,
      });
      setDirectName("");
      setDirectEmail("");
      setDirectPassword(generateTempPassword());
      await loadMembers();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to add member";
      toast({ title: "Add member failed", description: msg, variant: "destructive" });
    } finally {
      setAddingDirect(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!generatedInviteLink) return;
    await navigator.clipboard.writeText(generatedInviteLink);
    setCopiedLink(true);
    toast({ title: "Invite link copied to clipboard" });
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleRemoveMember = async (member: TeamMemberItem) => {
    if (!window.confirm(`Remove ${member.full_name || member.email} from the portal?`)) return;
    setRemovingId(member.id);
    try {
      await removeTeamMember(member.id);
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      toast({ title: "Member removed" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not remove member";
      toast({ title: "Removal failed", description: msg, variant: "destructive" });
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl bg-card border-border/70 max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Users className="h-4 w-4 text-primary" />
            Portal Access &amp; Team Management
          </DialogTitle>
          <DialogDescription className="text-xs">
            Invite teammates with a 72-hour onboarding link or add them directly with credentials. Public sign-up is disabled.
          </DialogDescription>
        </DialogHeader>

        {/* Mode Switch */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-secondary/70 border border-border/50 text-xs">
          <button
            type="button"
            onClick={() => setTab("invite")}
            className={`py-1.5 px-2 rounded-md font-medium flex items-center justify-center gap-1.5 transition-colors ${
              tab === "invite" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            Invite via Link / Email
          </button>
          <button
            type="button"
            onClick={() => setTab("direct")}
            className={`py-1.5 px-2 rounded-md font-medium flex items-center justify-center gap-1.5 transition-colors ${
              tab === "direct" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Add Person Directly
          </button>
        </div>

        {/* Tab 1: Invite Link / Email */}
        {tab === "invite" ? (
          <form onSubmit={handleInviteSubmit} className="space-y-3 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                  Work Email *
                </label>
                <input
                  type="email"
                  required
                  placeholder="teammate@company.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="w-full h-9 rounded-md bg-secondary/70 border border-border/60 px-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/60"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                  Full Name (optional)
                </label>
                <input
                  type="text"
                  placeholder="Alex Rivera"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  className="w-full h-9 rounded-md bg-secondary/70 border border-border/60 px-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/60"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
              <div className="sm:w-44">
                <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                  Portal Role
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="w-full h-9 rounded-md bg-secondary/70 border border-border/60 px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/60"
                >
                  {ROLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <Button type="submit" size="sm" className="h-9 flex-1 text-xs font-semibold gap-1.5" disabled={inviting}>
                {inviting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
                {inviting ? "Creating Invite..." : "Create Invite Link & Email"}
              </Button>
            </div>

            {generatedInviteLink && (
              <div className="rounded-lg border border-primary/40 bg-primary/5 p-3 space-y-2">
                <div className="text-[11px] font-semibold text-primary flex items-center gap-1.5">
                  <Link2 className="h-3.5 w-3.5" />
                  72-Hour Onboarding Invite Link
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={generatedInviteLink}
                    className="flex-1 h-8 rounded bg-background border border-border/60 px-2.5 text-[11px] font-mono text-foreground"
                  />
                  <Button type="button" variant="outline" size="sm" className="h-8 text-xs gap-1" onClick={handleCopyInviteLink}>
                    {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedLink ? "Copied" : "Copy"}
                  </Button>
                </div>
              </div>
            )}
          </form>
        ) : (
          /* Tab 2: Add Member Directly */
          <form onSubmit={handleDirectAddSubmit} className="space-y-3 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Alex Rivera"
                  value={directName}
                  onChange={(e) => setDirectName(e.target.value)}
                  className="w-full h-9 rounded-md bg-secondary/70 border border-border/60 px-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/60"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                  Work Email *
                </label>
                <input
                  type="email"
                  required
                  placeholder="alex@company.com"
                  value={directEmail}
                  onChange={(e) => setDirectEmail(e.target.value)}
                  className="w-full h-9 rounded-md bg-secondary/70 border border-border/60 px-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/60"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                  Temporary Password *
                </label>
                <div className="relative flex items-center gap-1">
                  <div className="relative flex-1">
                    <input
                      type={showDirectPassword ? "text" : "password"}
                      required
                      minLength={6}
                      value={directPassword}
                      onChange={(e) => setDirectPassword(e.target.value)}
                      className="w-full h-9 rounded-md bg-secondary/70 border border-border/60 pl-3 pr-8 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-primary/60"
                    />
                    <button
                      type="button"
                      onClick={() => setShowDirectPassword(!showDirectPassword)}
                      aria-label={showDirectPassword ? "Hide password" : "Show password"}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showDirectPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0"
                    title="Generate random password"
                    onClick={() => {
                      setDirectPassword(generateTempPassword());
                      setShowDirectPassword(true);
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                  Portal Role
                </label>
                <select
                  value={directRole}
                  onChange={(e) => setDirectRole(e.target.value)}
                  className="w-full h-9 rounded-md bg-secondary/70 border border-border/60 px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary/60"
                >
                  {ROLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <Button type="submit" size="sm" className="w-full h-9 text-xs font-semibold gap-1.5" disabled={addingDirect}>
              {addingDirect ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />}
              {addingDirect ? "Adding Member..." : "Add Member to Portal"}
            </Button>
          </form>
        )}

        {/* Current Team Members */}
        <div className="pt-3 border-t border-border/50 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5 text-primary" />
              Authorized Portal Members ({members.length})
            </span>
          </div>

          {loadingMembers ? (
            <div className="py-4 flex items-center justify-center text-xs text-muted-foreground gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading team...
            </div>
          ) : members.length === 0 ? (
            <p className="text-xs text-muted-foreground py-2">No members loaded.</p>
          ) : (
            <div className="max-h-52 overflow-y-auto divide-y divide-border/40 rounded-lg border border-border/50 bg-background/50">
              {members.map((m) => {
                const isSelf = user?.id === m.id || user?.email === m.email;
                return (
                  <div key={m.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-foreground truncate flex items-center gap-1.5">
                        <span>{m.full_name || m.email}</span>
                        {isSelf && (
                          <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                            You
                          </Badge>
                        )}
                      </div>
                      <div className="text-[11px] text-muted-foreground truncate">{m.email}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="secondary" className="text-[10px] capitalize">
                        {m.role.replace(/_/g, " ")}
                      </Badge>
                      {!isSelf && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          title="Remove portal access"
                          disabled={removingId === m.id}
                          onClick={() => handleRemoveMember(m)}
                        >
                          {removingId === m.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
