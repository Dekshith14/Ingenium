import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { motion, AnimatePresence } from "framer-motion";
import {
    Mic, MicOff, Volume2, VolumeX, Loader2, Play,
    MessageSquare, Brain, AudioLines, Send, ShieldCheck
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { sendInterviewMessage } from "@/lib/api";

interface VoiceInterviewAgentProps {
    interviewId: string;
    inviteToken: string;
    jobRole: string;
    onAdvance: (nextRound: string) => void;
    onComplete: () => void;
}

export default function VoiceInterviewAgent({
    interviewId,
    inviteToken,
    jobRole,
    onAdvance,
    onComplete,
}: VoiceInterviewAgentProps) {
    const { toast } = useToast();
    const [messages, setMessages] = useState<{ role: "ai" | "user"; content: string }[]>([]);
    const [currentRound, setCurrentRound] = useState("technical");
    const [isSpeaking, setIsSpeaking] = useState(false);
    const [isListening, setIsListening] = useState(false);
    const [transcript, setTranscript] = useState("");
    const [loading, setLoading] = useState(false);
    const [metadata, setMetadata] = useState<any>(null);

    const recognitionRef = useRef<any>(null);
    const speechRef = useRef<SpeechSynthesisUtterance | null>(null);

    // ─── AI Interaction ─────────────────────────────────────────────────────────

    const sendMessage = async (userMessage: string | null = null) => {
        setLoading(true);
        try {
            const data = await sendInterviewMessage(
                interviewId,
                userMessage,
                currentRound,
                jobRole,
                inviteToken
            );

            const aiContent = data.response;
            setMessages((prev) => [
                ...prev,
                ...(userMessage ? [{ role: "user" as const, content: userMessage }] : []),
                { role: "ai" as const, content: aiContent },
            ]);
            setMetadata(data.metadata);

            // Speak the AI response
            speakText(aiContent);

            if (data.shouldAdvance) {
                // Phase 1: Skip coding, transition Technical -> Behavioral
                const next = data.nextRound || (currentRound === "technical" ? "behavioral" : "completed");

                if (currentRound === "behavioral" || next === "completed") {
                    onComplete();
                } else {
                    setCurrentRound(next);
                    onAdvance(next);
                }
            }
        } catch (err: any) {
            toast({ title: "Error", description: err.message, variant: "destructive" });
        }
        setLoading(false);
    };

    // Start the interview if no messages exist
    useEffect(() => {
        if (messages.length === 0) {
            sendMessage(null);
        }
    }, []);

    // ─── TTS (AI Speaking) ───────────────────────────────────────────────────────

    const speakText = (text: string) => {
        if (!("speechSynthesis" in window)) return;

        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 1.0;
        utterance.pitch = 1.0;

        // Choose a consistent professional male voice
        const voices = window.speechSynthesis.getVoices();

        // Priority list for male voices across common OS/browsers
        const preferredMaleVoice = voices.find(v =>
            (v.name.toLowerCase().includes("male") ||
                v.name.toLowerCase().includes("david") ||
                v.name.toLowerCase().includes("mark") ||
                v.name.toLowerCase().includes("daniel") ||
                v.name.toLowerCase().includes("alex")) &&
            !v.name.toLowerCase().includes("female")
        );

        const preferredVoice = preferredMaleVoice ||
            voices.find(v => v.name.includes("Google") || v.name.includes("Premium")) ||
            voices[0];

        if (preferredVoice) utterance.voice = preferredVoice;

        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => {
            setIsSpeaking(false);
            // Automatically start listening after AI finishes speaking
            startListening();
        };
        utterance.onerror = () => setIsSpeaking(false);

        speechRef.current = utterance;
        window.speechSynthesis.speak(utterance);
    };

    const stopSpeaking = () => {
        window.speechSynthesis.cancel();
        setIsSpeaking(false);
    };

    // ─── STT (Candidate Listening) ──────────────────────────────────────────────

    const startListening = () => {
        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        if (!SpeechRecognition) {
            toast({ title: "Speech recognition not supported", variant: "destructive" });
            return;
        }

        if (isListening) return;

        const recognition = new SpeechRecognition();
        recognition.lang = "en-US";
        recognition.continuous = true;
        recognition.interimResults = true;

        recognition.onstart = () => setIsListening(true);
        recognition.onresult = (event: any) => {
            let fullTranscript = "";
            for (let i = 0; i < event.results.length; i++) {
                fullTranscript += event.results[i][0].transcript;
            }
            setTranscript(fullTranscript);
        };
        recognition.onerror = (event: any) => {
            console.error("STT Error", event.error);
            setIsListening(false);
        };
        recognition.onend = () => setIsListening(false);

        recognitionRef.current = recognition;
        recognition.start();
    };

    const stopListeningAndSend = () => {
        if (recognitionRef.current) {
            recognitionRef.current.stop();
        }
        setIsListening(false);
        if (transcript.trim()) {
            sendMessage(transcript.trim());
            setTranscript("");
        }
    };

    // Cleanup
    useEffect(() => {
        return () => {
            window.speechSynthesis.cancel();
            if (recognitionRef.current) recognitionRef.current.stop();
        };
    }, []);

    return (
        <div className="flex flex-col h-full max-w-4xl mx-auto p-4 space-y-6">
            {/* AI Status Area */}
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-12">
                <div className="relative">
                    {/* Pulse animation for voice activity */}
                    <AnimatePresence>
                        {isSpeaking && (
                            <motion.div
                                initial={{ scale: 0.8, opacity: 0 }}
                                animate={{ scale: [1, 1.5, 1], opacity: [0.1, 0.3, 0.1] }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 2, repeat: Infinity }}
                                className="absolute inset-0 bg-primary rounded-full blur-3xl shadow-[0_0_50px_rgba(34,211,238,0.5)]"
                            />
                        )}
                    </AnimatePresence>

                    <div className={`relative h-40 w-40 rounded-full flex items-center justify-center border-2 transition-all duration-500 ${isSpeaking ? 'border-primary shadow-[0_0_30px_rgba(34,211,238,0.3)] bg-primary/5' : 'border-border bg-secondary/30'}`}>
                        {isSpeaking ? (
                            <AudioLines className="h-16 w-16 text-primary animate-pulse" />
                        ) : isListening ? (
                            <Mic className="h-16 w-16 text-emerald-400 animate-bounce" />
                        ) : (
                            <Brain className="h-16 w-16 text-muted-foreground" />
                        )}
                    </div>
                </div>

                <div className="space-y-4 max-w-2xl">
                    <h2 className="text-2xl font-bold tracking-tight">
                        {isSpeaking ? "AI Interviewer is speaking..." : isListening ? "Listening to your answer..." : "Preparing next question..."}
                    </h2>
                    <p className="text-muted-foreground text-lg leading-relaxed italic">
                        {messages[messages.length - 1]?.role === "ai" ? `"${messages[messages.length - 1].content}"` : "..."}
                    </p>
                </div>
            </div>

            {/* Transcript / Action Area */}
            <div className="card-elevated rounded-2xl border border-border/50 p-6 flex flex-col space-y-4 shadow-2xl">
                <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-primary" />
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Candidate Response Panel</span>
                    </div>
                    {metadata && (
                        <div className="flex gap-2">
                            <span className="text-[10px] bg-primary/10 text-primary px-2 py-0.5 rounded-full border border-primary/20">
                                Focus: {metadata.focusing_on}
                            </span>
                            <span className="text-[10px] bg-amber-500/10 text-amber-500 px-2 py-0.5 rounded-full border border-amber-500/20">
                                Level: {metadata.difficulty_level}
                            </span>
                        </div>
                    )}
                </div>

                <div className="min-h-[100px] p-4 rounded-xl bg-background/50 border border-border/30 text-foreground text-lg">
                    {isListening ? (
                        transcript || <span className="text-muted-foreground animate-pulse">Waiting for your voice...</span>
                    ) : (
                        <span className="text-muted-foreground italic">Transcription will appear here...</span>
                    )}
                </div>

                <div className="flex gap-4">
                    {isListening ? (
                        <Button
                            variant="default"
                            className="flex-1 h-14 text-lg bg-emerald-500 hover:bg-emerald-600 rounded-xl"
                            onClick={stopListeningAndSend}
                        >
                            <Send className="h-5 w-5 mr-2" />
                            Finish Answer
                        </Button>
                    ) : (
                        <Button
                            disabled={isSpeaking || loading}
                            className="flex-1 h-14 text-lg rounded-xl"
                            onClick={() => isSpeaking ? stopSpeaking() : startListening()}
                        >
                            {isSpeaking ? <VolumeX className="h-5 w-5 mr-2" /> : <Mic className="h-5 w-5 mr-2" />}
                            {isSpeaking ? "Stop AI Voice" : "Answer with Voice"}
                        </Button>
                    )}
                </div>

                <p className="text-[10px] text-center text-muted-foreground">
                    Tip: You can start speaking as soon as the AI finishes. Use the button to submit manualy if auto-stop is slow.
                </p>
            </div>
        </div>
    );
}
