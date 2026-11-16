import React from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { ShieldAlert, ShieldCheck, Eye, Users, UserX, VideoOff, Layers, ExternalLink, Maximize2, AlertTriangle, Lock } from "lucide-react";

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

export function ProctoringSettings({ value, onChange, disabled }: ProctoringSettingsProps) {
  const updateField = (field: keyof ProctoringSettingsState, val: any) => {
    onChange({
      ...value,
      [field]: val,
    });
  };

  return (
    <Card className="border border-border/60 shadow-sm bg-card/60 backdrop-blur-sm">
      <CardHeader className="pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-indigo-500 shrink-0" />
              <CardTitle className="text-base font-semibold tracking-tight">
                Proctoring & Interview Integrity
              </CardTitle>
            </div>
            <CardDescription className="text-xs leading-relaxed">
              Configure real-time client-side proctoring rules, warning thresholds, and automated integrity protection.
            </CardDescription>
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-2.5 pt-1 sm:pt-0 border-t sm:border-t-0 border-border/40">
            <Badge variant={value.enabled ? "default" : "secondary"} className="text-xs font-mono">
              {value.enabled ? "PROCTORING ON" : "DISABLED"}
            </Badge>
            <Switch
              checked={value.enabled}
              onCheckedChange={(checked) => updateField("enabled", checked)}
              disabled={disabled}
            />
          </div>
        </div>
      </CardHeader>

      {value.enabled && (
        <CardContent className="space-y-6 pt-0 border-t border-border/40 mt-2">
          {/* Section A: Warning & Termination Configuration */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4">
            <div className="space-y-2">
              <Label className="text-xs font-medium text-foreground/80">Maximum Warnings Threshold</Label>
              <Select
                value={value.max_warnings.toString()}
                onValueChange={(val) => updateField("max_warnings", parseInt(val, 10))}
                disabled={disabled}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select limit" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1 Warning (Strict)</SelectItem>
                  <SelectItem value="2">2 Warnings</SelectItem>
                  <SelectItem value="3">3 Warnings (Recommended)</SelectItem>
                  <SelectItem value="4">4 Warnings</SelectItem>
                  <SelectItem value="5">5 Warnings (Lenient)</SelectItem>
                  <SelectItem value="10">10 Warnings (Extended)</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Exceeding this count will trigger the termination or flagging action.
              </p>
            </div>

            <div className="space-y-2 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-xs font-medium text-foreground/80">Automatic Termination</Label>
                  <p className="text-[11px] text-muted-foreground">
                    End interview immediately when max warnings are reached.
                  </p>
                </div>
                <Switch
                  checked={value.auto_terminate}
                  onCheckedChange={(checked) => updateField("auto_terminate", checked)}
                  disabled={disabled}
                />
              </div>
              <div className="text-[11px] bg-muted/40 p-2 rounded border border-border/30 text-muted-foreground flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>Violations persist server-side with cryptographic deduplication.</span>
              </div>
            </div>
          </div>

          {/* Section B: Individual Proctoring Rules */}
          <div className="space-y-3 pt-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              Active Detection Rules
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* 1. Face Presence Detection */}
              <div className="flex items-start justify-between p-3 rounded-lg border border-border/40 bg-background/50 hover:bg-muted/20 transition-colors">
                <div className="flex gap-2.5 items-start">
                  <Eye className="w-4 h-4 text-blue-500 mt-0.5 shrink-0" />
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium">Face Detection</span>
                      <Badge variant="outline" className="text-[10px] py-0 px-1 text-blue-500 border-blue-500/30">HIGH</Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Continuous on-device detection of candidate presence.
                    </p>
                  </div>
                </div>
                <Switch
                  checked={value.face_detection_enabled}
                  onCheckedChange={(chk) => updateField("face_detection_enabled", chk)}
                  disabled={disabled}
                />
              </div>

              {/* 2. Multiple Face Detection */}
              <div className="flex items-start justify-between p-3 rounded-lg border border-border/40 bg-background/50 hover:bg-muted/20 transition-colors">
                <div className="flex gap-2.5 items-start">
                  <Users className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium">Multiple Faces</span>
                      <Badge variant="outline" className="text-[10px] py-0 px-1 text-amber-500 border-amber-500/30">HIGH</Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Flags unauthorized additional individuals in camera view.
                    </p>
                  </div>
                </div>
                <Switch
                  checked={value.multiple_face_detection_enabled}
                  onCheckedChange={(chk) => updateField("multiple_face_detection_enabled", chk)}
                  disabled={disabled}
                />
              </div>

              {/* 3. Candidate Absence Detection */}
              <div className="flex items-start justify-between p-3 rounded-lg border border-border/40 bg-background/50 hover:bg-muted/20 transition-colors">
                <div className="flex gap-2.5 items-start">
                  <UserX className="w-4 h-4 text-rose-500 mt-0.5 shrink-0" />
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium">Absence Detection</span>
                      <Badge variant="outline" className="text-[10px] py-0 px-1 text-rose-500 border-rose-500/30">MEDIUM</Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Detects candidate stepping away (with 5-second grace window).
                    </p>
                  </div>
                </div>
                <Switch
                  checked={value.absence_detection_enabled}
                  onCheckedChange={(chk) => updateField("absence_detection_enabled", chk)}
                  disabled={disabled}
                />
              </div>

              {/* 4. Camera Disconnect */}
              <div className="flex items-start justify-between p-3 rounded-lg border border-border/40 bg-background/50 hover:bg-muted/20 transition-colors">
                <div className="flex gap-2.5 items-start">
                  <VideoOff className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium">Camera Disconnect</span>
                      <Badge variant="outline" className="text-[10px] py-0 px-1 text-red-500 border-red-500/30">HIGH</Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Detects webcam hardware disconnects or driver drops.
                    </p>
                  </div>
                </div>
                <Switch
                  checked={value.camera_disconnect_detection_enabled}
                  onCheckedChange={(chk) => updateField("camera_disconnect_detection_enabled", chk)}
                  disabled={disabled}
                />
              </div>

              {/* 5. Tab Switching */}
              <div className="flex items-start justify-between p-3 rounded-lg border border-border/40 bg-background/50 hover:bg-muted/20 transition-colors">
                <div className="flex gap-2.5 items-start">
                  <Layers className="w-4 h-4 text-indigo-500 mt-0.5 shrink-0" />
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium">Tab Switching</span>
                      <Badge variant="outline" className="text-[10px] py-0 px-1 text-indigo-500 border-indigo-500/30">HIGH</Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Monitors Document Visibility API for tab blur/switching.
                    </p>
                  </div>
                </div>
                <Switch
                  checked={value.tab_switch_detection_enabled}
                  onCheckedChange={(chk) => updateField("tab_switch_detection_enabled", chk)}
                  disabled={disabled}
                />
              </div>

              {/* 6. Window Focus */}
              <div className="flex items-start justify-between p-3 rounded-lg border border-border/40 bg-background/50 hover:bg-muted/20 transition-colors">
                <div className="flex gap-2.5 items-start">
                  <ExternalLink className="w-4 h-4 text-sky-500 mt-0.5 shrink-0" />
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium">Window Focus</span>
                      <Badge variant="outline" className="text-[10px] py-0 px-1 text-sky-500 border-sky-500/30">MEDIUM</Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Detects interaction with other desktop applications.
                    </p>
                  </div>
                </div>
                <Switch
                  checked={value.window_focus_detection_enabled}
                  onCheckedChange={(chk) => updateField("window_focus_detection_enabled", chk)}
                  disabled={disabled}
                />
              </div>

              {/* 7. Fullscreen Exit */}
              <div className="flex items-start justify-between p-3 rounded-lg border border-border/40 bg-background/50 hover:bg-muted/20 transition-colors">
                <div className="flex gap-2.5 items-start">
                  <Maximize2 className="w-4 h-4 text-teal-500 mt-0.5 shrink-0" />
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium">Fullscreen Exit</span>
                      <Badge variant="outline" className="text-[10px] py-0 px-1 text-teal-500 border-teal-500/30">LOW</Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Warns if the candidate leaves enforced fullscreen view.
                    </p>
                  </div>
                </div>
                <Switch
                  checked={value.fullscreen_detection_enabled}
                  onCheckedChange={(chk) => updateField("fullscreen_detection_enabled", chk)}
                  disabled={disabled}
                />
              </div>

              {/* 8. Camera Permission Revocation */}
              <div className="flex items-start justify-between p-3 rounded-lg border border-border/40 bg-background/50 hover:bg-muted/20 transition-colors">
                <div className="flex gap-2.5 items-start">
                  <AlertTriangle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium">Permission Revocation</span>
                      <Badge variant="outline" className="text-[10px] py-0 px-1 text-red-600 border-red-600/30">CRITICAL</Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Immediate alert if candidate revokes camera permissions.
                    </p>
                  </div>
                </div>
                <Switch
                  checked={value.camera_permission_detection_enabled ?? true}
                  onCheckedChange={(chk) => updateField("camera_permission_detection_enabled", chk)}
                  disabled={disabled}
                />
              </div>
            </div>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
export default ProctoringSettings;