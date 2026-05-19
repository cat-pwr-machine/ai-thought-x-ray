import React, { useState, useEffect } from 'react';
import { 
  Plus, 
  Trash2, 
  Globe, 
  Key, 
  Cpu, 
  DollarSign, 
  Check, 
  X, 
  Loader2,
  AlertCircle,
  ShieldAlert
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { aiWrapper } from '../services/aiService';

interface ModelManagerProps {
  onClose: () => void;
  onRefresh: () => void;
}

export default function ModelManager({ onClose, onRefresh }: ModelManagerProps) {
  const [models, setModels] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const [formData, setFormData] = useState({
    displayName: '',
    providerType: 'openai', 
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    modelName: '',
    inputCost1K: 0,
    outputCost1K: 0
  });

  const providerPresets: Record<string, string> = {
    openai: 'https://api.openai.com/v1',
    anthropic: '', // Native SDK handles it
    gemini: '',    // Native SDK handles it
    xai: 'https://api.x.ai/v1',
    mistral: 'https://api.mistral.ai/v1',
    deepseek: 'https://api.deepseek.com',
    perplexity: 'https://api.perplexity.ai',
    groq: 'https://api.groq.com/openai/v1'
  };

  const handleProviderChange = (type: string) => {
    setFormData({
      ...formData,
      providerType: type,
      baseUrl: providerPresets[type] || ''
    });
  };

  const fetchCustomModels = async () => {
    try {
      setLoading(true);
      const providers = await aiWrapper.fetchModels();
      const customProvider = providers.find((p: any) => p.id === 'custom');
      // Note: providers already has the custom models but let's re-fetch if needed or 
      // just extract from here. The backend /api/models already merges them.
      // However, we might want a dedicated list in the UI.
      // Our register model API returns the full list or we can just refresh the app.
      setModels(customProvider?.models || []);
    } catch (err) {
      setError('Failed to fetch models');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomModels();
  }, []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await aiWrapper.registerModel(formData);
      setIsAdding(false);
      setFormData({
        displayName: '',
        providerType: 'openai',
        baseUrl: '',
        apiKey: '',
        modelName: '',
        inputCost1K: 0,
        outputCost1K: 0
      });
      await fetchCustomModels();
      onRefresh(); // Refresh parent app models
    } catch (err: any) {
      setError(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (customId: number, displayName: string) => {
    if (!confirm(`Are you sure you want to delete ${displayName}?`)) return;
    try {
      setLoading(true);
      await aiWrapper.deleteModel(customId);
      await fetchCustomModels();
      onRefresh(); // Refresh parent app models
    } catch (err) {
      setError('Failed to delete model');
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-ink/80 backdrop-blur-md"
    >
      <motion.div 
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        className="bg-surface w-full max-w-2xl rounded-2xl border border-ink/10 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <header className="px-8 py-6 border-b border-ink/5 flex items-center justify-between bg-surface/50">
          <div>
            <h2 className="text-xl font-black text-ink flex items-center gap-3">
              <Cpu className="text-accent" />
              API REGISTRY
            </h2>
            <p className="text-[10px] font-mono opacity-40 uppercase tracking-widest mt-1">Manage Universal LLM Endpoints</p>
          </div>
          <button 
            onClick={onClose}
            className="p-2 hover:bg-ink/5 rounded-full transition-colors"
          >
            <X size={20} className="opacity-40" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-8">
          {error && (
            <div className="mb-6 p-4 bg-red-500/10 border border-red-500/20 rounded-xl flex items-start gap-4 text-red-500">
              <AlertCircle size={18} className="shrink-0 mt-0.5" />
              <p className="text-xs font-mono font-bold leading-relaxed">{error}</p>
            </div>
          )}

          <div className="flex items-center justify-between mb-8">
            <h3 className="hud-label font-bold text-ink/60">Registered_Endpoints</h3>
            {!isAdding && (
              <button 
                onClick={() => setIsAdding(true)}
                className="flex items-center gap-2 px-4 py-2 bg-ink text-surface rounded-lg font-mono text-[10px] font-black uppercase tracking-widest hover:bg-accent transition-all active:scale-95"
              >
                <Plus size={14} /> Add Model
              </button>
            )}
          </div>

          <AnimatePresence mode="wait">
            {isAdding ? (
              <motion.form 
                key="form"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                onSubmit={handleRegister}
                className="space-y-6 bg-ink/[0.02] p-6 rounded-2xl border border-ink/5"
              >
                <div className="grid grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="hud-label text-[9px] opacity-40 px-1">Provider Type</label>
                    <select 
                      className="w-full bg-surface border border-ink/10 rounded-xl px-4 py-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-accent/30 transition-all appearance-none cursor-pointer"
                      value={formData.providerType}
                      onChange={e => handleProviderChange(e.target.value)}
                    >
                      <option value="openai">OpenAI (Official)</option>
                      <option value="anthropic">Anthropic (Claude)</option>
                      <option value="gemini">Google Gemini</option>
                      <option value="xai">xAI (Grok)</option>
                      <option value="mistral">Mistral AI</option>
                      <option value="deepseek">DeepSeek</option>
                      <option value="perplexity">Perplexity</option>
                      <option value="groq">Groq</option>
                      <option value="custom">Other OpenAI Compatible</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="hud-label text-[9px] opacity-40 px-1">Display Name</label>
                    <div className="relative">
                      <input 
                        required
                        type="text" 
                        placeholder="e.g. My Llama 3"
                        className="w-full bg-surface border border-ink/10 rounded-xl px-4 py-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-accent/30 transition-all"
                        value={formData.displayName}
                        onChange={e => setFormData({...formData, displayName: e.target.value})}
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="hud-label text-[9px] opacity-40 px-1">Model Name / ID</label>
                    <div className="relative">
                      <input 
                        required
                        type="text" 
                        placeholder="e.g. claude-3-5-sonnet"
                        className="w-full bg-surface border border-ink/10 rounded-xl px-4 py-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-accent/30 transition-all"
                        value={formData.modelName}
                        onChange={e => setFormData({...formData, modelName: e.target.value})}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className={`hud-label text-[9px] px-1 ${(formData.providerType === 'anthropic' || formData.providerType === 'gemini') ? 'opacity-20' : 'opacity-40'}`}>
                      Base URL { (formData.providerType === 'anthropic' || formData.providerType === 'gemini') && '(Not Required)' }
                    </label>
                    <div className="relative flex items-center">
                      <Globe className={`absolute left-4 opacity-20`} size={14} />
                      <input 
                        type="url" 
                        disabled={formData.providerType === 'anthropic' || formData.providerType === 'gemini'}
                        placeholder={providerPresets[formData.providerType] || "https://api.example.com/v1"}
                        className={`w-full bg-surface border border-ink/10 rounded-xl pl-11 pr-4 py-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-accent/30 transition-all ${ (formData.providerType === 'anthropic' || formData.providerType === 'gemini') ? 'opacity-30 cursor-not-allowed' : '' }`}
                        value={formData.baseUrl}
                        onChange={e => setFormData({...formData, baseUrl: e.target.value})}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="hud-label text-[9px] opacity-40 px-1">API Key</label>
                  <div className="relative flex items-center">
                    <Key className="absolute left-4 opacity-20" size={14} />
                    <input 
                      required
                      type="password" 
                      placeholder="sk-..."
                      className="w-full bg-surface border border-ink/10 rounded-xl pl-11 pr-4 py-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-accent/30 transition-all"
                      value={formData.apiKey}
                      onChange={e => setFormData({...formData, apiKey: e.target.value})}
                    />
                  </div>
                  <p className="text-[10px] opacity-40 font-mono flex items-center gap-1.5 px-1">
                    <ShieldAlert size={10} className="text-accent" />
                    Sensitive data is stored locally in the registry database.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="hud-label text-[9px] opacity-40 px-1">Input $/1K Tokens</label>
                    <div className="relative flex items-center">
                      <DollarSign className="absolute left-4 opacity-20" size={14} />
                      <input 
                        type="number" 
                        step="0.0001"
                        className="w-full bg-surface border border-ink/10 rounded-xl pl-11 pr-4 py-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-accent/30 transition-all"
                        value={formData.inputCost1K}
                        onChange={e => setFormData({...formData, inputCost1K: parseFloat(e.target.value) || 0})}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="hud-label text-[9px] opacity-40 px-1">Output $/1K Tokens</label>
                    <div className="relative flex items-center">
                      <DollarSign className="absolute left-4 opacity-20" size={14} />
                      <input 
                        type="number" 
                        step="0.0001"
                        className="w-full bg-surface border border-ink/10 rounded-xl pl-11 pr-4 py-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-accent/30 transition-all"
                        value={formData.outputCost1K}
                        onChange={e => setFormData({...formData, outputCost1K: parseFloat(e.target.value) || 0})}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex gap-4 pt-4">
                  <button 
                    type="button"
                    onClick={() => setIsAdding(false)}
                    className="flex-1 px-6 py-3 border border-ink/10 rounded-xl text-xs font-mono font-bold hover:bg-ink/5 transition-all"
                  >
                    CANCEL
                  </button>
                  <button 
                    disabled={loading}
                    type="submit"
                    className="flex-3 bg-ink text-surface px-6 py-3 rounded-xl text-xs font-mono font-black flex items-center justify-center gap-3 hover:bg-black transition-all disabled:opacity-50"
                  >
                    {loading ? <Loader2 className="animate-spin" size={16} /> : <Check size={16} />}
                    REGISTER_ENDPOINT
                  </button>
                </div>
              </motion.form>
            ) : (
              <motion.div 
                key="list"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="space-y-4"
              >
                {models.length === 0 ? (
                  <div className="py-20 flex flex-col items-center justify-center gap-4 opacity-20 grayscale">
                    <Globe size={48} strokeWidth={1} />
                    <span className="font-mono text-[10px] font-black uppercase tracking-widest">No custom endpoints configured</span>
                  </div>
                ) : (
                  models.map((model: any) => (
                    <div key={model.id} className="group flex items-center justify-between p-5 bg-surface border border-ink/10 rounded-2xl hover:border-accent hover:shadow-xl hover:shadow-accent/5 transition-all duration-300">
                      <div className="flex items-center gap-5">
                        <div className="w-12 h-12 bg-ink text-surface rounded-xl flex items-center justify-center overflow-hidden relative">
                          <Cpu size={20} className="z-10" />
                          <div className="absolute inset-0 bg-gradient-to-tr from-accent to-transparent opacity-20" />
                        </div>
                        <div>
                          <h4 className="text-sm font-black text-ink">{model.name}</h4>
                          <div className="flex items-center gap-3 mt-1.5 opacity-40 font-mono text-[9px] uppercase tracking-wider">
                            <span className="flex items-center gap-1 font-bold text-accent">{model.provider_type}</span>
                            <span className="h-2 w-px bg-ink/20" />
                            <span className="flex items-center gap-1"><Globe size={10} /> {model.model_name}</span>
                            <span className="h-2 w-px bg-ink/20" />
                            <span className="flex items-center gap-1"><DollarSign size={10} /> {(model.inputCost1M + model.outputCost1M) / 1000} TCO/1K</span>
                          </div>
                        </div>
                      </div>
                      
                      <button 
                        onClick={() => handleDelete(model.customId, model.name)}
                        className="p-3 text-red-500 opacity-0 group-hover:opacity-100 bg-red-500/0 hover:bg-red-500/10 rounded-xl transition-all"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <footer className="px-8 py-5 border-t border-ink/5 bg-ink/[0.02]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 opacity-30">
              <div className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />
              <span className="font-mono text-[9px] font-bold uppercase tracking-widest">Registry_Daemon_Running</span>
            </div>
          </div>
        </footer>
      </motion.div>
    </motion.div>
  );
}
