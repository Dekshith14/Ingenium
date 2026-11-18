import React, { useState, useEffect } from "react";
import { WifiOff, RefreshCw } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

export function NetworkStatusBanner() {
  const [isOnline, setIsOnline] = useState<boolean>(() => typeof navigator !== "undefined" ? navigator.onLine : true);
  const [wasOffline, setWasOffline] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      // Briefly show reconnected notification before vanishing
      setTimeout(() => setWasOffline(false), 3000);
    };

    const handleOffline = () => {
      setIsOnline(false);
      setWasOffline(true);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (isOnline && !wasOffline) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ y: -40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: -40, opacity: 0 }}
        className="fixed top-0 left-0 right-0 z-[10000] flex items-center justify-center pointer-events-none"
      >
        <div className={`mt-3 px-4 py-2 rounded-lg text-xs font-semibold shadow-xl border flex items-center gap-2.5 backdrop-blur-md pointer-events-auto ${
          !isOnline 
            ? "bg-destructive text-destructive-foreground border-destructive/50" 
            : "bg-emerald-600 text-white border-emerald-500"
        }`}>
          {!isOnline ? (
            <>
              <WifiOff className="w-4 h-4 animate-pulse" />
              <span>Connection lost. Attempting to reconnect...</span>
            </>
          ) : (
            <>
              <RefreshCw className="w-4 h-4" />
              <span>Connection restored. Assessment synchronized.</span>
            </>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
export default NetworkStatusBanner;
