import React from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Shield,
  Eye,
  Users,
  UserX,
  VideoOff,
  Layers,
  ExternalLink,
  Maximize2,
  AlertTriangle,
  Lock,
} from "lucide-react";

export interface ProctoringSettingsState {
  enabled: boolean;
  max_warnings: number;
  auto_terminate: boolean;
  face_detection_enabled: boolean;
  multiple_face_detection_enabled: boolean;
  absence_detection_enabled: boolean;
  camera_disconnect_detection_enabled: boolean;
  tab_switch_detection_enabled: boolean;
  window_focus_detection_enabled: boolean;
  fullscreen_detection_enabled: boolean;
  camera_permission_detection_enabled?: boolean;
  suspicious_interruption_detection_enabled?: boolean;
}

interface ProctoringSettingsProps {
  value: ProctoringSettingsState;
  onChange: (value: ProctoringSettingsState) => void;
  disabled?: boolean;
}

const RULES: Array<{
  key: keyof ProctoringSettingsState;
  label: string;
  description: string;
  severity: "low" | "medium" | "high" | "critical";
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    key: "face_detection_enabled",
    label: "Face detection",
    description: "Continuous on-device candidate presence verification",
    severity: "high",
    icon: Eye,
  },
  {
    key: "multiple_face_detection_enabled",
    label: "Multiple faces",
    description: "Flags unauthorized additional people in camera view",
    severity: "high",
    icon: Users,
  },
  {
    key: "absence_detection_enabled",
    label: "Absence detection",
    description: "Flags candidate stepping away after a 5s grace window",
    severity: "medium",
    icon: UserX,
  },
  {
    key: "camera_disconnect_detection_enabled",
    label: "Camera disconnect",
    description: "Detects video stream drops or webcam hardware disconnection",
    severity: "high",
    icon: VideoOff,
  },
  {
    key: "tab_switch_detection_enabled",
    label: "Tab switching",
    description: "Monitors document visibility changes and browser tab switches",
    severity: "high",
    icon: Layers,
  },
  {
    key: "window_focus_detection_enabled",
    label: "Window focus",
    description: "Monitors candidate interacting with external desktop windows",
    severity: "medium",
    icon: ExternalLink,
  },
  {
    key: "fullscreen_detection_enabled",
    label: "Fullscreen enforcement",
    description: "Alerts when candidate exits enforced fullscreen view",
    severity: "low",
    icon: Maximize2,
  },
  {
    key: "camera_permission_detection_enabled",
    label: "Permission revocation",
    description: "Immediate alert if candidate revokes camera or mic access",
    severity: "critical",
    icon: AlertTriangle,
  },
];

export function ProctoringSettings({ value, onChange, disabled }: ProctoringSettingsProps) {
  const updateField = (field: keyof ProctoringSettingsState, val: any) => {
    onChange({
      ...value,
      [field]: val,
    });
  };

  return (
    <div className="rounded-xl border border-border/60 bg-card p-5 space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground tracking-tight">
              Proctoring & Integrity
            </h3>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed max-w-xl">
            Client-side proctoring rules, warning thresholds, and automated session protections.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0 pt-0.5">
          <span className="text-xs text-muted-foreground">
            {value.enabled ? "Active" : "Disabled"}
          </span>
          <Switch
            checked={value.enabled}
            onCheckedChange={(checked) => updateField("enabled", checked)}
            disabled={disabled}
            aria-label="Toggle proctoring"
          />
        </div>
      </div>

      {value.enabled && (
        <div className="space-y-5 pt-3 border-t border-border/40">
          {/* Thresholds */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-foreground">
                Warning threshold
              </Label>
              <Select
                value={value.max_warnings.toString()}
                onValueChange={(val) => updateField("max_warnings", parseInt(val, 10))}
                disabled={disabled}
              >
                <SelectTrigger className="h-8 text-xs bg-secondary/30 border-border/60">
                  <SelectValue placeholder="Select limit" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1 warning (Strict)</SelectItem>
                  <SelectItem value="2">2 warnings</SelectItem>
                  <SelectItem value="3">3 warnings (Standard)</SelectItem>
                  <SelectItem value="4">4 warnings</SelectItem>
                  <SelectItem value="5">5 warnings (Lenient)</SelectItem>
                  <SelectItem value="10">10 warnings</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Violations exceeding this trigger session termination or flagging.
              </p>
            </div>

            <div className="space-y-1.5 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-3 pt-0.5">
                <div>
                  <Label className="text-xs font-medium text-foreground">
                    Auto-terminate on limit
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Conclude the interview automatically when warnings expire.
                  </p>
                </div>
                <Switch
                  checked={value.auto_terminate}
                  onCheckedChange={(checked) => updateField("auto_terminate", checked)}
                  disabled={disabled}
                />
              </div>

              <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 pt-1">
                <Lock className="w-3 h-3 text-muted-foreground shrink-0" />
                <span>Violations persist server-side with deduplicated audit logs.</span>
              </div>
            </div>
          </div>

          {/* Detection Rules Grid */}
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                Active detection rules
              </span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {RULES.filter((r) => Boolean(value[r.key])).length} of {RULES.length} enabled
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {RULES.map((rule) => {
                const Icon = rule.icon;
                const isChecked = Boolean(value[rule.key] ?? true);

                return (
                  <div
                    key={rule.key}
                    className="flex items-start justify-between gap-3 p-3.5 rounded-lg border border-border/50 bg-secondary/15 hover:bg-secondary/30 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1 pr-1">
                      <Icon className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
                      <div className="min-w-0 space-y-1">
                        <div className="text-xs font-medium text-foreground">
                          {rule.label}
                        </div>
                        <p className="text-[11px] text-muted-foreground leading-relaxed">
                          {rule.description}
                        </p>
                      </div>
                    </div>
                    <Switch
                      checked={isChecked}
                      onCheckedChange={(chk) => updateField(rule.key, chk)}
                      disabled={disabled}
                      className="shrink-0 mt-0.5"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ProctoringSettings;