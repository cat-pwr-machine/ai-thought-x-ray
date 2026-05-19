import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { 
  Zap, 
  Activity, 
  Terminal, 
  Database, 
  ChevronRight, 
  Search, 
  Cpu, 
  Clock,
  LayoutGrid,
  Send,
  Copy,
  Check,
  RefreshCcw,
  ExternalLink,
  X,
  AlertTriangle,
  Layers,
  Fingerprint,
  Info,
  Maximize2,
  Settings
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import ReactMarkdown from "react-markdown";
import { diffWords } from "diff";
import remarkGfm from "remark-gfm";
import { aiWrapper } from "./services/aiService";
import ThoughtTree from "./components/ThoughtTree";
import ModelManager from "./components/ModelManager";

// --- Components ---

const PanelHeader = ({ title, icon: Icon, extra }: any) => (
  <header className="flex items-center justify-between px-6 h-14 border-b border-ink/10 bg-surface/50 backdrop-blur-sm sticky top-0 z-20">
    <div className="flex items-center gap-3">
      {Icon && <Icon size={14} className="opacity-40" />}
      <span className="hud-label font-black text-ink">{title}</span>
    </div>
    {extra && <div className="flex gap-2">{extra}</div>}
  </header>
);

const MetricCard = ({ label, value, unit, variant = "default" }: any) => (
  <div className={`p-5 min-w-[140px] border border-ink/10 relative overflow-hidden group ${variant === "dark" ? "bg-ink text-surface" : "bg-surface"}`}>
    <div className="hud-label mb-2 block">{label}</div>
    <div className="flex items-end justify-between">
      <span className="font-display text-2xl font-black">{value}</span>
      <span className="font-mono text-[9px] opacity-30 mb-1 font-bold">{unit}</span>
    </div>
    <div className={`absolute bottom-0 left-0 h-0.5 w-0 group-hover:w-full transition-all duration-500 ${variant === "dark" ? "bg-accent" : "bg-ink"}`} />
  </div>
);

// --- Main App ---

export default function App() {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [logs, setLogs] = useState<any[]>([]);
  const [selectedLog, setSelectedLog] = useState<any>(null);
  const [streamingData, setStreamingData] = useState<any>(null);
  const [copied, setCopied] = useState(false);
  const [viewMode, setViewMode] = useState<"document" | "tree" | "diff">("document");
  const [providers, setProviders] = useState<any[]>([]);
  const [selectedModel, setSelectedModel] = useState("");
  const [selectedProvider, setSelectedProvider] = useState("");
  const [showModelManager, setShowModelManager] = useState(false);

  const initModels = useCallback(async () => {
    try {
      const data = await aiWrapper.fetchModels();
      setProviders(data);
      if (data.length > 0) {
        if (!selectedProvider) {
          setSelectedProvider(data[0].id);
          if (data[0].models.length > 0) {
            setSelectedModel(data[0].models[0].id);
          }
        } else {
          // Verify if current selection still exists
          const provider = data.find((p: any) => p.id === selectedProvider);
          if (!provider) {
            setSelectedProvider(data[0].id);
            setSelectedModel(data[0].models[0].id);
          } else {
            const modelExists = provider.models.some((m: any) => m.id === selectedModel);
            if (!modelExists && provider.models.length > 0) {
              setSelectedModel(provider.models[0].id);
            }
          }
        }
      }
    } catch (err) {
      console.error("Failed to load models config:", err);
    }
  }, [selectedProvider, selectedModel]);

  useEffect(() => {
    initModels();
  }, []);

  const [diffTargetLog, setDiffTargetLog] = useState<any>(null);
  const [sandboxNodeIndex, setSandboxNodeIndex] = useState<number | null>(null);
  const [isConfirmingClear, setIsConfirmingClear] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const currentDisplayLog = selectedLog || streamingData;
  const totalCost = useMemo(() => {
    if (!Array.isArray(logs)) return 0;
    return logs.reduce((acc, log) => acc + (log.token_usage?.cost_usd || 0), 0);
  }, [logs]);
  
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    refreshLogs();
  }, []);

  useEffect(() => {
    if (loading) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [streamingData, loading]);

  const refreshLogs = async () => {
    const data = await aiWrapper.getLogs();
    setLogs(Array.isArray(data) ? data : []);
  };

  const handleClearLogs = async () => {
    if (!isConfirmingClear) {
      setIsConfirmingClear(true);
      setTimeout(() => setIsConfirmingClear(false), 3000);
      return;
    }
    try {
      setLoading(true);
      await aiWrapper.clearLogs();
      setLogs([]);
      setSelectedLog(null);
      setStreamingData(null);
      setIsConfirmingClear(false);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleAbort = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setLoading(false);
    }
  };

  const handleNodeClick = useCallback((index: number) => {
    setSandboxNodeIndex(index);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    setLoading(true);
    setSelectedLog(null);
    setStreamingData({ input_text: input, output_text: "", metadata: { parsed: {} } });
    abortControllerRef.current = new AbortController();

    const parentId = sandboxNodeIndex !== null ? (selectedLog?.id || currentDisplayLog?.id) : null;
    const nodeIndex = sandboxNodeIndex;
    setSandboxNodeIndex(null);

    try {
      const stream = aiWrapper.generateWithXRayStream(
        input, 
        selectedModel, 
        abortControllerRef.current.signal, 
        parentId, 
        nodeIndex || undefined,
        selectedProvider
      );
      for await (const update of stream) {
        setStreamingData((prev: any) => ({
          ...prev,
          output_text: update.text,
          metadata: { parsed: update.parsed }
        }));
      }
      setInput("");
      await refreshLogs();
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-screen bg-panel text-ink font-sans overflow-hidden p-3 gap-3 mission-grid">
      
      {/* Sidebar: Command History */}
      <aside className="w-80 flex flex-col bg-panel border border-ink/10 shadow-2xl rounded-xl overflow-hidden backdrop-blur-xl">
        <PanelHeader 
          title="Operation History" 
          icon={Terminal} 
          extra={
            <div className="flex gap-2">
              <button 
                onClick={() => setShowModelManager(true)}
                className="opacity-40 hover:opacity-100 transition-opacity"
                title="Model Registry"
              >
                <Settings size={12} />
              </button>
              <button onClick={refreshLogs} className="hover:rotate-180 transition-transform duration-700 opacity-40 hover:opacity-100">
                <RefreshCcw size={12} />
              </button>
            </div>
          } 
        />
        
        <div className="p-4 bg-ink/[0.03] border-b border-ink/5">
          <div className="flex justify-between items-end">
            <span className="hud-label">Accumulated Resources</span>
            <span className="font-mono text-[10px] font-black text-accent">${totalCost.toFixed(6)}</span>
          </div>
          <div className="space-y-3 mt-3">
            <div className="flex flex-col gap-1.5">
              <span className="font-mono text-[8px] opacity-40 font-bold uppercase tracking-wider">Strategic_Network</span>
              <div className="grid grid-cols-3 gap-1">
                {providers.map(p => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setSelectedProvider(p.id);
                      setSelectedModel(p.models[0].id);
                    }}
                    className={`font-mono text-[8px] border border-ink/10 py-1.5 transition-all rounded truncate px-1 ${selectedProvider === p.id ? "bg-ink text-surface font-black shadow-lg" : "opacity-40 hover:opacity-100 bg-surface/50"}`}
                    title={p.name}
                  >
                    {p.id === 'custom' ? 'REGISTRY' : p.name.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="font-mono text-[8px] opacity-40 font-bold uppercase tracking-wider">Selected_Logic_Core</span>
              <select 
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="w-full bg-surface border border-ink/10 font-mono text-[9px] font-black p-2 rounded focus:outline-none focus:ring-1 focus:ring-accent appearance-none text-ink uppercase"
              >
                {providers.find(p => p.id === selectedProvider)?.models.map(m => (
                  <option key={m.id} value={m.id}>{m.name.toUpperCase().replace(/\s+/g, '_')}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto scrollbar-hide p-2 space-y-1">
          {(!Array.isArray(logs) || logs.length === 0) && (
            <div className="p-12 text-center opacity-20 italic text-[10px] items-center flex flex-col gap-3">
              <Fingerprint size={32} strokeWidth={1} />
              NO_LOGS_FOUND_IN_BUFFER
            </div>
          )}
          <AnimatePresence initial={false}>
            {Array.isArray(logs) && logs.map((log, idx) => (
              <motion.div
                key={log.id}
                initial={{ x: -20, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                transition={{ delay: idx * 0.05 }}
                onClick={() => {
                  setSelectedLog(log);
                  setStreamingData(null);
                }}
                className={`p-4 border border-transparent rounded-lg cursor-pointer transition-all relative group ${
                  selectedLog?.id === log.id 
                    ? "bg-ink text-surface shadow-xl" 
                    : "hover:bg-surface hover:border-ink/5"
                }`}
              >
                <div className="flex justify-between items-start mb-1">
                  <span className={`font-mono text-[9px] font-black opacity-40 ${selectedLog?.id === log.id ? "text-accent border-accent/20" : ""}`}>
                    {new Date(log.timestamp).toLocaleTimeString()}
                  </span>
                  <span className="font-mono text-[7px] px-1.5 py-0.5 rounded-full bg-accent/10 text-accent font-black">
                    {log.model_name.replace(/gpt-|gemini-|o1-/g, '').substring(0, 5).toUpperCase()}
                  </span>
                </div>
                <p className="text-[11px] leading-snug line-clamp-2 font-medium tracking-tight mb-2">
                  {log.input_text}
                </p>
                <div className="flex gap-2">
                  {log.metadata?.parsed?.steps?.length > 0 && (
                     <div className="flex items-center gap-1">
                       <Layers size={8} className="opacity-40" />
                       <span className="font-mono text-[7px] opacity-60 font-bold">{log.metadata.parsed.steps.length} STAGES</span>
                     </div>
                  )}
                {log.token_usage?.cost_usd > 0 && (
                  <span className="font-mono text-[7px] text-green-600 font-black">
                    ${log.token_usage.cost_usd.toFixed(6)}
                  </span>
                )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        <footer className="p-4 border-t border-ink/5 bg-ink/[0.02] flex items-center justify-between">
          <div className="flex items-center gap-2 opacity-30">
            <Database size={10} />
            <span className="font-mono text-[8px] font-black uppercase tracking-widest">Local_Cache_Active</span>
          </div>
          <button 
            onClick={handleClearLogs}
            className={`text-[9px] font-mono transition-all font-black uppercase underline decoration-accent/30 underline-offset-4 ${isConfirmingClear ? 'text-red-500 animate-pulse' : 'opacity-40 hover:opacity-100 hover:text-accent'}`}
          >
            {isConfirmingClear ? "WIPE_V1_CONFIRM?" : "Purge buffer"}
          </button>
        </footer>
      </aside>

      {/* Main Panel: Workspace */}
      <main className="flex-1 flex flex-col bg-surface border border-ink/10 shadow-2xl rounded-xl overflow-hidden relative">
        <PanelHeader 
          title="Analysis Workspace" 
          icon={Activity} 
          extra={
                <div className="flex items-center gap-4">
                  <button 
                    onClick={() => setShowGuide(true)}
                    className="p-2 hover:bg-ink/5 rounded-full transition-colors opacity-40 hover:opacity-100"
                    title="User Guide"
                  >
                    <Info size={18} />
                  </button>
                  <div className="flex flex-col items-end">
                    <span className="hud-label !opacity-30">Diagnostic Engine</span>
                    <span className="font-display text-[10px] font-black text-accent uppercase">{selectedProvider} Mission Control</span>
                  </div>
                  <div className="w-[1px] h-6 bg-ink/10" />
                  <Fingerprint size={16} className="opacity-10" />
                </div>
          }
        />

        <div className="flex-1 flex overflow-hidden">
          {/* Main Scroller */}
          <div className="flex-1 flex flex-col bg-bg/30">
            <div className="flex-1 overflow-y-auto p-8 space-y-10 scrollbar-hide" ref={scrollRef}>
              <AnimatePresence mode="wait">
                {!currentDisplayLog && !loading ? (
                  <motion.div 
                    key="empty"
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    className="h-full flex flex-col items-center justify-center text-center opacity-10 pointer-events-none select-none"
                  >
                    <Terminal size={80} strokeWidth={0.5} />
                    <p className="mt-8 font-display text-4xl font-black uppercase tracking-tighter">Ready for Scan</p>
                    <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.4em] font-bold">Waiting for input payload to intercept</p>
                  </motion.div>
                ) : (
                  <motion.div 
                    key="content"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="max-w-4xl mx-auto w-full space-y-12 pb-20"
                  >
                    {/* Prompt Summary */}
                    <div className="space-y-4">
                      <div className="flex items-center gap-3">
                        <div className="w-1 h-3 bg-accent rounded-full" />
                        <span className="hud-label font-black text-ink">Payload_Intercept</span>
                      </div>
                      <div className="relative group p-1">
                        <div className="absolute inset-0 bg-ink/5 rounded-xl -rotate-1 group-hover:rotate-0 transition-transform duration-500" />
                        <div className="relative p-6 bg-surface border border-ink/10 rounded-xl shadow-sm">
                          <p className="text-base font-semibold leading-relaxed tracking-tight text-ink/80 italic">
                            "{currentDisplayLog?.input_text}"
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Result Card */}
                    <div className="space-y-6">
                      <div className="flex justify-between items-center bg-ink p-3 rounded-lg text-surface shadow-lg">
                        <div className="flex items-center gap-3 px-2">
                          <Zap size={14} className="text-accent fill-accent" />
                          <span className="font-display text-[11px] font-black uppercase tracking-[0.2em]">Validated_Output</span>
                        </div>
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleCopy(currentDisplayLog?.metadata?.parsed?.action || currentDisplayLog?.output_text)}
                            className="p-2 hover:bg-surface/10 rounded-md transition-colors border border-surface/5 flex items-center gap-2"
                          >
                           <span className="font-mono text-[9px] font-bold uppercase">{copied ? 'COPIED' : 'COPY_RAW'}</span>
                            {copied ? <Check size={12} /> : <Copy size={12} />}
                          </button>
                        </div>
                      </div>
                      
                      <div className="p-px bg-gradient-to-br from-ink/10 via-accent/5 to-ink/10 rounded-2xl">
                        <div className="p-10 bg-surface rounded-[calc(1rem-1px)] shadow-sm min-h-[400px]">
                          <div className="prose prose-neutral max-w-none prose-sm font-sans text-ink leading-relaxed prose-headings:font-display prose-headings:font-black prose-headings:uppercase prose-headings:tracking-tighter prose-p:opacity-90 prose-strong:font-black prose-code:bg-bg/50 prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded prose-pre:bg-ink prose-pre:text-surface prose-pre:p-6 prose-pre:rounded-xl">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>
                              {currentDisplayLog?.metadata?.parsed?.action || currentDisplayLog?.output_text || ""}
                            </ReactMarkdown>
                          </div>
                          {loading && (
                            <div className="flex items-center gap-3 mt-12 text-accent">
                              <RefreshCcw size={14} className="animate-spin" />
                              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] animate-pulse">Streaming Bitstream...</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    <div ref={messagesEndRef} />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Float Input Bar */}
            <div className="absolute bottom-8 left-1/2 -translate-x-1/2 w-full max-w-2xl px-6 z-30">
              <div className="bg-surface/80 backdrop-blur-2xl p-2 border border-ink/10 rounded-2xl shadow-2xl overflow-hidden ring-4 ring-bg">
                <form onSubmit={handleSubmit} className="relative flex items-center gap-2">
                   <div className="pl-4 opacity-30">
                     <Terminal size={18} />
                   </div>
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={loading ? "System busy: Processing request..." : "Inject new instruction for diagnostic scan..."}
                    disabled={loading}
                    className="flex-1 bg-transparent py-4 px-2 focus:outline-none text-sm font-bold placeholder:font-normal placeholder:opacity-30 tracking-tight"
                  />
                  <div className="flex gap-1 pr-1">
                    {loading && (
                      <button
                        type="button"
                        onClick={handleAbort}
                        className="bg-red-600 text-white p-3 rounded-xl hover:bg-red-700 transition-colors shadow-lg active:scale-95"
                      >
                        <X size={18} />
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={loading || !input.trim()}
                      className={`p-3 rounded-xl transition-all shadow-lg active:scale-95 flex items-center justify-center ${loading || !input.trim() ? "bg-ink/5 text-ink/20" : "bg-ink text-surface hover:shadow-accent/20"}`}
                    >
                      {loading ? <Activity size={18} className="animate-spin text-accent" /> : <Send size={18} />}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Right Panel: Diagnostic Inspector */}
      <aside className="w-[480px] flex flex-col bg-panel border border-ink/10 shadow-2xl rounded-xl overflow-hidden backdrop-blur-xl">
        <PanelHeader 
          title="Diagnostic Telemetry" 
          icon={Zap}
          extra={
            <div className="flex gap-1.5 p-1 bg-ink/5 rounded-lg border border-ink/5">
              {[
                { id: "document", icon: Terminal, label: "LOG" },
                { id: "tree", icon: LayoutGrid, label: "XRAY" },
                { id: "diff", icon: RefreshCcw, label: "DIFF" },
              ].map(mode => (
                <button
                  key={mode.id}
                  onClick={() => setViewMode(mode.id as any)}
                  className={`flex items-center gap-2 px-3 py-1 rounded-md transition-all font-mono text-[9px] font-black uppercase ${viewMode === mode.id ? "bg-surface text-ink shadow-sm" : "opacity-40 hover:opacity-100 hover:bg-surface/50"}`}
                >
                  <mode.icon size={10} />
                  {mode.label}
                </button>
              ))}
            </div>
          }
        />

        <div className="flex-1 overflow-y-auto p-8 space-y-10 scrollbar-hide">
          <AnimatePresence mode="wait">
            {viewMode === "document" && (
              <motion.div 
                key="doc"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="space-y-10"
              >
                {/* Reasoning Buffer */}
                <section className="space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b border-ink/10">
                    <div className="flex items-center gap-3">
                      <Cpu size={14} className="text-accent" />
                      <span className="hud-label font-black text-ink">Cognitive_Trace</span>
                    </div>
                    <div className="flex gap-1.5">
                       {currentDisplayLog?.metadata?.parsed?.health?.thought === "closed" && <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full" />}
                       {currentDisplayLog?.metadata?.parsed?.health?.thought === "open" && <span className="w-1.5 h-1.5 bg-accent rounded-full animate-ping" />}
                       <Info size={10} className="opacity-20 ml-2" />
                    </div>
                  </div>
                  <div className="bg-surface p-6 rounded-xl border border-ink/5 font-mono text-[11px] leading-relaxed min-h-[160px] whitespace-pre-wrap shadow-sm text-ink/80 relative">
                    <div className="absolute top-4 right-4 opacity-5 uppercase font-black text-[32px] pointer-events-none select-none">BUFFER_01</div>
                    {currentDisplayLog?.metadata?.parsed?.thought ? (
                      currentDisplayLog.metadata.parsed.thought
                    ) : (
                      <div className="h-20 flex items-center justify-center opacity-20 italic font-sans text-xs">Waiting for logical decomposition...</div>
                    )}
                  </div>
                </section>

                {/* Tactical Buffer */}
                <section className="space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b border-ink/10">
                    <div className="flex items-center gap-3">
                      <Layers size={14} className="text-accent" />
                      <span className="hud-label font-black text-ink">Strategic_Buffer</span>
                    </div>
                  </div>
                  <div className="bg-ink text-surface p-6 rounded-xl font-mono text-[11px] leading-relaxed min-h-[120px] whitespace-pre-wrap shadow-xl border border-surface/5">
                    <div className="hud-label !opacity-30 mb-2 border-b border-surface/10 pb-2">Plan_Verification_Layer</div>
                    {currentDisplayLog?.metadata?.parsed?.plan ? (
                      currentDisplayLog.metadata.parsed.plan
                    ) : (
                      <div className="opacity-20 italic font-sans text-xs flex flex-col items-center gap-2 mt-4">
                        <Activity size={24} strokeWidth={1} />
                        NO_STRATEGY_CAPTURED
                      </div>
                    )}
                  </div>
                </section>
              </motion.div>
            )}

            {viewMode === "tree" && (
              <motion.div 
                key="tree"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="h-full flex flex-col space-y-6"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Database size={14} className="opacity-40" />
                    <span className="hud-label font-black">Memory_Graph_V1</span>
                  </div>
                  <button className="opacity-30 hover:opacity-100 transition-opacity"><Maximize2 size={12} /></button>
                </div>
                
                <div className="flex-1 bg-surface rounded-2xl border border-ink/10 overflow-hidden relative shadow-inner min-h-[400px]">
                   {currentDisplayLog?.metadata?.parsed?.mermaid ? (
                      <ThoughtTree 
                        chart={currentDisplayLog.metadata.parsed.mermaid} 
                        onNodeClick={handleNodeClick}
                      />
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center opacity-10 gap-3">
                        <Search size={40} strokeWidth={1} />
                        <span className="font-mono text-[10px] font-bold">NO_MAPPED_COORDINATES</span>
                      </div>
                    )}

                    {/* Sandbox Alert */}
                    <AnimatePresence>
                      {sandboxNodeIndex !== null && (
                        <motion.div 
                          initial={{ opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 20 }}
                          className="absolute bottom-6 left-6 right-6 bg-ink text-surface p-5 rounded-xl border border-accent shadow-2xl z-50 ring-4 ring-ink/50"
                        >
                          <div className="flex items-center justify-between mb-3 border-b border-surface/10 pb-2">
                            <div className="flex items-center gap-2">
                              <Zap size={12} className="text-accent fill-accent" />
                              <span className="font-display font-black uppercase text-[10px] tracking-widest text-accent">Branching Logic: Stage {sandboxNodeIndex}</span>
                            </div>
                            <button onClick={() => setSandboxNodeIndex(null)} className="opacity-40 hover:opacity-100 transition-opacity"><X size={14} /></button>
                          </div>
                          
                          <div className="p-2 bg-accent/10 border border-accent/20 rounded-lg mb-4 flex gap-3 items-start">
                             <AlertTriangle size={14} className="text-accent shrink-0 mt-0.5" />
                             <p className="text-[10px] font-mono leading-tight opacity-70">
                               SYSTEM_ALERT: Rolling back model state. Note that external filesystem mutations or cross-API calls remain persisted.
                             </p>
                          </div>

                          <div className="flex items-center gap-2">
                             <div className="h-1.5 w-1.5 rounded-full bg-accent animate-ping" />
                             <span className="font-mono text-[9px] font-black uppercase tracking-[0.2em] text-accent">Sandbox_Environment_Active</span>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                </div>
              </motion.div>
            )}

            {viewMode === "diff" && (
                <motion.div 
                  key="diff"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-6 h-full flex flex-col"
                >
                  <div className="bg-ink p-4 rounded-xl shadow-lg border border-surface/5">
                    <span className="hud-label !opacity-30 mb-2 block border-b border-surface/10 pb-1">Comparison Matrix</span>
                    <select 
                      className="w-full bg-surface/5 text-surface text-[10px] font-mono p-2 rounded focus:outline-none border border-surface/10 font-bold uppercase"
                      onChange={(e) => setDiffTargetLog(Array.isArray(logs) ? logs.find(l => l.id === parseInt(e.target.value)) : null)}
                    >
                      <option value="">Select Target for Baseline Comparison</option>
                      {Array.isArray(logs) && logs.filter(l => l.id !== currentDisplayLog?.id).map(l => (
                        <option key={l.id} value={l.id}>PRO_SCAN_{l.id}: {l.input_text.substring(0, 30)}...</option>
                      ))}
                    </select>
                  </div>

                  <div className="flex-1 space-y-4 overflow-y-auto pr-1">
                    <div className="bg-surface p-6 rounded-xl border border-ink/10 shadow-sm relative overflow-hidden">
                       <div className="absolute top-0 left-0 w-1 h-full bg-accent opacity-20" />
                       <span className="hud-label font-black text-accent mb-3 block">Baseline (Current)</span>
                       <div className="whitespace-pre-wrap font-mono text-[10px] opacity-80 leading-relaxed">
                         {currentDisplayLog?.metadata?.parsed?.thought || "None Recorded"}
                       </div>
                    </div>

                    <div className="bg-surface p-6 rounded-xl border border-ink/10 shadow-sm relative overflow-hidden">
                      <div className="absolute top-0 left-0 w-1 h-full bg-ink opacity-20" />
                      <span className="hud-label font-black text-ink mb-3 block">Comparator (Target)</span>
                      <div className="whitespace-pre-wrap font-mono text-[10px] leading-relaxed">
                        {diffTargetLog ? (
                           (() => {
                            const diff = diffWords(
                              currentDisplayLog?.metadata?.parsed?.thought || "",
                              diffTargetLog.metadata?.parsed?.thought || ""
                            );
                            return diff.map((part, i) => (
                              <span 
                                key={i} 
                                className={part.added ? "bg-accent/20 text-accent font-black border-b border-accent/30" : part.removed ? "bg-red-500/10 text-red-600 line-through decoration-red-600/30" : "opacity-50"}
                              >
                                {part.value}
                              </span>
                            ));
                           })()
                        ) : (
                          <div className="h-20 flex items-center justify-center italic opacity-30 text-[10px]">Select a comparator trace above</div>
                        )}
                      </div>
                    </div>
                  </div>
                </motion.div>
            )}
          </AnimatePresence>

          {/* Metrics Section */}
          <section className="space-y-6 pt-10 border-t border-ink/5">
             <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Activity size={14} className="opacity-40" />
                  <span className="hud-label font-black text-ink">Resource_Telemetry</span>
                </div>
                <div className={`px-2 py-0.5 rounded font-mono text-[8px] font-black uppercase ${currentDisplayLog?.metadata?.sentinel?.status === 'TRIGGERED' ? 'bg-red-500 text-white' : 'bg-green-500/10 text-green-600 border border-green-500/20'}`}>
                  {currentDisplayLog?.metadata?.sentinel?.status === 'TRIGGERED' ? 'Security Breach' : 'System Secure'}
                </div>
             </div>

             <div className="flex gap-4">
                <MetricCard 
                  label="Token Intake" 
                  value={currentDisplayLog?.token_usage?.total_tokens || 0} 
                  unit="UNITS" 
                />
                <MetricCard 
                  label="Mission Cost" 
                  value={`$${currentDisplayLog?.token_usage?.cost_usd?.toFixed(6) || "0.000000"}`} 
                  unit="USD"
                  variant="dark"
                />
             </div>

             {/* Sentinel Alerts */}
             <AnimatePresence>
               {(currentDisplayLog?.metadata?.sentinel?.status === "TRIGGERED" || currentDisplayLog?.metadata?.sentinel?.status === "SUSPICIOUS") && (
                 <motion.div
                   initial={{ opacity: 0, y: 10 }}
                   animate={{ opacity: 1, y: 0 }}
                   className={`p-5 rounded-xl border-2 flex gap-4 ${currentDisplayLog?.metadata?.sentinel?.status === "TRIGGERED" ? "bg-red-500 border-red-600 text-white shadow-red-500/20" : "bg-yellow-400 border-yellow-500 text-ink shadow-yellow-400/20"}`}
                 >
                   <Zap size={20} className={`${currentDisplayLog?.metadata?.sentinel?.status === "TRIGGERED" ? "fill-white" : "fill-ink"}`} />
                   <div className="space-y-1">
                      <div className="font-display font-black uppercase text-xs tracking-widest">Sentinel_Alert_Intercepted</div>
                      <p className="font-mono text-[10px] leading-tight font-bold opacity-80 uppercase">
                        {currentDisplayLog?.metadata?.sentinel?.reason || "Irregular heuristic detected in thought chain. Monitoring for data leakage."}
                      </p>
                   </div>
                 </motion.div>
               )}
             </AnimatePresence>

             <div className="bg-ink/[0.03] p-4 rounded-xl flex items-center justify-between border border-ink/5">
                <div className="flex items-center gap-3">
                   <div className={`h-2 w-2 rounded-full ${currentDisplayLog?.token_usage?.total_tokens > 8000 ? 'bg-yellow-500 animate-pulse' : 'bg-accent'}`} />
                   <span className="hud-label font-black !opacity-100">Load_Metric: {currentDisplayLog?.token_usage?.total_tokens > 8000 ? 'Warning' : 'Nominal'}</span>
                </div>
                <div className="font-mono text-[9px] font-black opacity-30">V1.0.4 - ALPHA</div>
             </div>
          </section>

          <div className="pt-20 flex flex-col items-center gap-2 opacity-10">
             <Fingerprint size={32} strokeWidth={1} />
             <span className="font-mono text-[8px] font-black tracking-[0.5em] uppercase">Authorized_Scan_Only</span>
          </div>

          <AnimatePresence>
            {showModelManager && (
              <ModelManager 
                onClose={() => setShowModelManager(false)} 
                onRefresh={initModels} 
              />
            )}
          </AnimatePresence>

          {/* User Guide Modal */}
          <AnimatePresence>
            {showGuide && (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[100] bg-ink/80 backdrop-blur-xl flex items-center justify-center p-6"
              >
                <motion.div 
                  initial={{ scale: 0.9, y: 20 }}
                  animate={{ scale: 1, y: 0 }}
                  className="bg-surface w-full max-w-2xl max-h-[80vh] rounded-3xl overflow-hidden shadow-2xl flex flex-col"
                >
                  <header className="p-8 border-b border-ink/5 flex justify-between items-center bg-bg">
                    <div className="flex items-center gap-4">
                      <Zap className="text-accent" size={32} />
                      <div>
                        <h2 className="font-display text-2xl font-black uppercase tracking-tighter">Diagnostic Manual</h2>
                        <p className="font-mono text-[10px] opacity-40 font-bold uppercase tracking-widest text-ink">X-Ray System v1.0.4 Protocol</p>
                      </div>
                    </div>
                    <button onClick={() => setShowGuide(false)} className="p-3 hover:bg-ink/5 rounded-full"><X size={24}/></button>
                  </header>
                  <div className="flex-1 overflow-y-auto p-10 space-y-12">
                    <section className="space-y-4">
                      <h3 className="hud-label font-black text-accent text-sm">01. 思考の解剖 (X-Ray)</h3>
                      <p className="text-sm leading-relaxed opacity-80">
                        プロンプトを送信すると、AIの応答は自動的に <strong>&lt;thought&gt; (思考)</strong>, <strong>&lt;plan&gt; (計画)</strong>, <strong>&lt;action&gt; (回答)</strong> の3つに分解されます。右側のTelemetryパネルでAIの「生の悩み」を確認できます。
                      </p>
                    </section>
                    <section className="space-y-4">
                      <h3 className="hud-label font-black text-accent text-sm">02. 論理ツリーとサンドボックス</h3>
                      <p className="text-sm leading-relaxed opacity-80">
                        View Modeを <strong>'XRAY'</strong> に切り替えると、思考ステップが視覚化されます。特定のノードをクリックすると「その時点」からのやり直し（ブランチ生成）が可能です。
                      </p>
                    </section>
                    <section className="space-y-4">
                      <h3 className="hud-label font-black text-accent text-sm">03. センチネル・シールド</h3>
                      <p className="text-sm leading-relaxed opacity-80">
                        AIが無限ループに陥ったり、不自然な反復を開始した場合は <strong>Sentinel Shield</strong> が自動的に接続を遮断し、APIコストの増大を防ぎます。
                      </p>
                    </section>
                    <section className="space-y-4">
                      <h3 className="hud-label font-black text-accent text-sm">04. ユニバーサル・レジストリ</h3>
                      <p className="text-sm leading-relaxed opacity-80">
                        履歴パネルの <strong>⚙️ (Settings)</strong> から、Anthropic (Claude), Google Gemini, OpenAI, およびOpenAI互換のローカルLLM (Ollama等) をGUI経由で自由に追加・管理できます。
                      </p>
                      <p className="text-sm leading-relaxed opacity-60 italic">
                        ※ 公式モデルのデフォルトAPIキーは .env ファイルで管理されますが、レジストリから個別のキーを設定することも可能です。
                      </p>
                    </section>
                  </div>
                  <footer className="p-8 border-t border-ink/5 bg-bg flex justify-center">
                    <button 
                      onClick={() => setShowGuide(false)}
                      className="bg-ink text-surface px-12 py-4 rounded-xl font-display font-black uppercase tracking-widest hover:bg-accent hover:text-ink transition-all shadow-xl"
                    >
                      Acknowledge
                    </button>
                  </footer>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </aside>

      <style>{`
        .scrollbar-hide::-webkit-scrollbar {
          display: none;
        }
        .mission-grid {
          background-color: var(--color-bg);
        }
        .prose pre::-webkit-scrollbar {
          height: 4px;
        }
        .prose pre::-webkit-scrollbar-thumb {
          background: rgba(255,255,255,0.1);
          border-radius: 2px;
        }
      `}</style>
    </div>
  );
}
