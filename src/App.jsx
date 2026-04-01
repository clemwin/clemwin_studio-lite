import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Wand2,
  ImageIcon,
  Sparkles,
  RefreshCw,
  Eraser,
  MousePointer2,
  Download,
  Trash2,
  AlertCircle,
  ArrowRight,
  History,
  Search,
  ZoomIn,
  ZoomOut,
  Info,
  Waves,
  Brush,
} from 'lucide-react';

const apiKey = '';
const GENERATE_MODEL = 'imagen-4.0-generate-001';
const EDIT_MODEL = 'gemini-2.5-flash-image-preview';
const VISION_MODEL = 'gemini-2.5-flash-preview-09-2025';

export default function App() {
  const [view, setView] = useState('lab');
  const [prompt, setPrompt] = useState('');
  const [currentImage, setCurrentImage] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [history, setHistory] = useState([]);

  // Advanced Manual Edit State
  const [zoom, setZoom] = useState(1);
  const [selectionPoint, setSelectionPoint] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const fileInputRef = useRef(null);
  const scrollContainerRef = useRef(null);

  const saveToHistory = (imageUrl, promptText, type) => {
    const newItem = {
      id: Date.now(),
      url: imageUrl,
      prompt: promptText,
      type: type,
      timestamp: new Date().toLocaleTimeString(),
    };
    setHistory((prev) => [newItem, ...prev].slice(0, 12));
  };

  const fetchWithRetry = async (url, options, maxRetries = 5) => {
    let lastError;
    for (let i = 0; i < maxRetries; i++) {
      try {
        const response = await fetch(url, options);
        if (response.ok) return response;
        const errorData = await response.json().catch(() => ({}));
        if (response.status !== 429 && response.status < 500) {
          throw new Error(
            errorData.error?.message || `API Error: ${response.status}`
          );
        }
        lastError = new Error(
          errorData.error?.message || `API Error: ${response.status}`
        );
      } catch (err) {
        lastError = err;
        if (i === maxRetries - 1) throw err;
      }
      await new Promise((r) => setTimeout(r, Math.pow(2, i) * 1000));
    }
    throw lastError;
  };

  const handleApiError = (err) => {
    console.error('Studio Error:', err);
    setError(err.message || 'Request failed. Please try again later.');
    setLoading(false);
    setIsAnalyzing(false);
  };

  const generateImage = async () => {
    if (!prompt.trim()) return;
    setLoading(true);
    setError(null);
    setAnalysis(null);

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GENERATE_MODEL}:predict?key=${apiKey}`;
    const payload = {
      instances: { prompt: prompt },
      parameters: { sampleCount: 1 },
    };

    try {
      const response = await fetchWithRetry(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      const base64 = result.predictions?.[0]?.bytesBase64Encoded;
      if (!base64) throw new Error('No image returned.');
      const imageUrl = `data:image/png;base64,${base64}`;
      setCurrentImage(imageUrl);
      saveToHistory(imageUrl, prompt, 'generated');
      setLoading(false);
    } catch (err) {
      handleApiError(err);
    }
  };

  const analyzeImage = async () => {
    if (!currentImage) return;
    setIsAnalyzing(true);
    setError(null);

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${VISION_MODEL}:generateContent?key=${apiKey}`;
    const base64Data = currentImage.split(',')[1];

    const payload = {
      contents: [
        {
          parts: [
            {
              text: 'Provide a detailed analysis of this image. Identify all main subjects, the background setting, color palette, lighting style, and any specific objects or people included. Format as a professional report.',
            },
            { inlineData: { mimeType: 'image/png', data: base64Data } },
          ],
        },
      ],
    };

    try {
      const response = await fetchWithRetry(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      const text = result.candidates?.[0]?.content?.parts?.[0]?.text;
      setAnalysis(text);
      setIsAnalyzing(false);
    } catch (err) {
      handleApiError(err);
    }
  };

  const runAiEdit = async (customPrompt, modeLabel) => {
    if (!currentImage) return;
    setLoading(true);
    setError(null);

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${EDIT_MODEL}:generateContent?key=${apiKey}`;
    const base64Data = currentImage.split(',')[1];

    const payload = {
      contents: [
        {
          parts: [
            { text: customPrompt },
            { inlineData: { mimeType: 'image/png', data: base64Data } },
          ],
        },
      ],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
    };

    try {
      const response = await fetchWithRetry(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      const base64 = result.candidates?.[0]?.content?.parts?.find(
        (p) => p.inlineData
      )?.inlineData?.data;
      if (base64) {
        const imageUrl = `data:image/png;base64,${base64}`;
        setCurrentImage(imageUrl);
        saveToHistory(imageUrl, prompt || modeLabel, modeLabel);
        setSelectionPoint(null);
      } else {
        throw new Error('Edit failed: No data returned.');
      }
      setLoading(false);
    } catch (err) {
      handleApiError(err);
    }
  };

  const manualEdit = (mode) => {
    if (!prompt.trim() && mode !== 'remove') {
      setError('Please describe the edit you want to make.');
      return;
    }

    let editPrompt = '';
    if (mode === 'remove') {
      editPrompt = `Precisely remove the object or subject at the specified location and fill the area perfectly to match the surrounding texture. Location: X:${
        selectionPoint?.x || 50
      }%, Y:${selectionPoint?.y || 50}%.`;
    } else {
      editPrompt = `Identify the part at X:${selectionPoint?.x || 50}%, Y:${
        selectionPoint?.y || 50
      }% and ${prompt}. Ensure it blends naturally.`;
    }

    runAiEdit(editPrompt, 'manual-edit');
  };

  const handleImageClick = (e) => {
    if (view !== 'manual') return;
    const rect = e.target.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setSelectionPoint({ x: Math.round(x), y: Math.round(y) });
  };

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setCurrentImage(reader.result);
        setError(null);
        setSelectionPoint(null);
        setAnalysis(null);
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 font-sans p-4 md:p-8 flex flex-col items-center">
      <div className="max-w-7xl w-full">
        {/* Header */}
        <header className="flex flex-col sm:flex-row items-center justify-between gap-6 mb-8 border-b border-white/5 pb-8">
          <div className="flex items-center gap-4">
            <div className="bg-gradient-to-br from-indigo-500 to-purple-600 p-3 rounded-2xl shadow-xl shadow-indigo-500/20">
              <Sparkles className="w-8 h-8 text-white" />
            </div>
            <div>
              <h1 className="text-4xl font-black tracking-tighter italic uppercase leading-none">
                CLEMWIN STUDIO
              </h1>
              <span className="text-[10px] tracking-[0.4em] font-bold text-indigo-400 uppercase">
                Pro Vision Engine
              </span>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-2 px-6 py-3 bg-slate-800 hover:bg-slate-700 rounded-2xl text-sm font-bold transition-all border border-white/5"
            >
              <ImageIcon className="w-4 h-4" />
              Upload Source
            </button>
            <input
              type="file"
              ref={fileInputRef}
              className="hidden"
              accept="image/*"
              onChange={handleFileUpload}
            />
          </div>
        </header>

        {/* Navigation */}
        <div className="flex gap-2 mb-8 overflow-x-auto pb-2 no-scrollbar">
          <button
            onClick={() => {
              setView('lab');
              setError(null);
            }}
            className={`px-6 py-3 rounded-2xl flex items-center gap-2 text-sm font-bold transition-all shrink-0 ${
              view === 'lab'
                ? 'bg-indigo-600 shadow-lg'
                : 'bg-slate-800 hover:bg-slate-700'
            }`}
          >
            <Wand2 className="w-4 h-4" /> Creative Lab
          </button>
          <button
            onClick={() => {
              setView('manual');
              setError(null);
            }}
            className={`px-6 py-3 rounded-2xl flex items-center gap-2 text-sm font-bold transition-all shrink-0 ${
              view === 'manual'
                ? 'bg-indigo-600 shadow-lg'
                : 'bg-slate-800 hover:bg-slate-700'
            }`}
          >
            <Brush className="w-4 h-4" /> Precision Edit
          </button>
          <button
            onClick={() => {
              setView('analysis');
              analyzeImage();
            }}
            className={`px-6 py-3 rounded-2xl flex items-center gap-2 text-sm font-bold transition-all shrink-0 ${
              view === 'analysis'
                ? 'bg-indigo-600 shadow-lg'
                : 'bg-slate-800 hover:bg-slate-700'
            }`}
          >
            <Search className="w-4 h-4" /> Scene Analysis
          </button>
        </div>

        <div className="grid lg:grid-cols-12 gap-8 items-start">
          {/* Main Workspace */}
          <div className="lg:col-span-8 flex flex-col gap-4">
            <div className="bg-slate-900 rounded-[2.5rem] min-h-[600px] flex flex-col relative overflow-hidden border border-white/10 shadow-2xl">
              {/* Canvas Controls */}
              <div className="absolute top-6 left-6 z-20 flex gap-2">
                <button
                  onClick={() => setZoom((prev) => Math.max(1, prev - 0.5))}
                  className="p-2 bg-slate-800/80 backdrop-blur rounded-lg hover:bg-indigo-600 transition-colors"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setZoom((prev) => Math.min(5, prev + 0.5))}
                  className="p-2 bg-slate-800/80 backdrop-blur rounded-lg hover:bg-indigo-600 transition-colors"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
              </div>

              {/* Water Wary Loading Animation */}
              {loading && (
                <div className="absolute inset-0 z-50 bg-[#020617]/80 backdrop-blur-md flex flex-col items-center justify-center overflow-hidden">
                  <div className="water-wary-container relative w-64 h-64 flex items-center justify-center">
                    <div className="wave-bg absolute inset-0 bg-indigo-600/20 rounded-full animate-pulse"></div>
                    <div className="wave-layer absolute bottom-0 left-0 right-0 h-1/2 bg-indigo-500/40 rounded-t-[50%] animate-wave"></div>
                    <Waves className="w-16 h-16 text-indigo-400 relative z-10 animate-bounce" />
                  </div>
                  <div className="text-center mt-8">
                    <h2 className="text-2xl font-black italic text-white tracking-widest">
                      CLEMWIN PROCESSING
                    </h2>
                    <p className="text-indigo-400 text-xs font-bold uppercase tracking-[0.5em] mt-2">
                      Fluid AI Computation
                    </p>
                  </div>
                </div>
              )}

              <div
                ref={scrollContainerRef}
                className="flex-1 flex items-center justify-center p-8 overflow-auto custom-scrollbar bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:24px_24px]"
              >
                {currentImage ? (
                  <div
                    className="relative transition-transform duration-300 ease-out"
                    style={{ transform: `scale(${zoom})` }}
                  >
                    <img
                      src={currentImage}
                      onClick={handleImageClick}
                      className={`max-w-full rounded-xl shadow-2xl transition-all ${
                        view === 'manual'
                          ? 'cursor-crosshair hover:ring-4 hover:ring-indigo-500/20'
                          : ''
                      }`}
                      alt="Work"
                    />
                    {selectionPoint && view === 'manual' && (
                      <div
                        className="absolute w-10 h-10 -translate-x-1/2 -translate-y-1/2 z-30"
                        style={{
                          left: `${selectionPoint.x}%`,
                          top: `${selectionPoint.y}%`,
                        }}
                      >
                        <div className="w-full h-full border-2 border-indigo-400 rounded-full animate-ping bg-indigo-500/20"></div>
                        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 bg-indigo-400 rounded-full shadow-[0_0_10px_#6366f1]"></div>
                        <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-indigo-600 text-[8px] px-2 py-0.5 rounded whitespace-nowrap font-bold text-white shadow-lg">
                          TARGET LOCKED
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-center space-y-6 opacity-30">
                    <ImageIcon className="w-20 h-20 mx-auto" />
                    <p className="font-bold uppercase tracking-widest text-xs">
                      Awaiting Vision Input
                    </p>
                  </div>
                )}
              </div>

              {/* Ready Made Analysis Result */}
              {view === 'analysis' && analysis && (
                <div className="absolute inset-0 z-40 bg-slate-900/95 backdrop-blur p-10 overflow-y-auto custom-scrollbar animate-in fade-in slide-in-from-bottom-4">
                  <div className="flex items-center justify-between mb-8">
                    <div className="flex items-center gap-3">
                      <Info className="w-6 h-6 text-indigo-400" />
                      <h2 className="text-2xl font-black italic tracking-tighter">
                        SCENE ANALYSIS
                      </h2>
                    </div>
                    <button
                      onClick={() => setView('lab')}
                      className="p-2 bg-slate-800 rounded-xl hover:bg-red-500/20 hover:text-red-400 transition-all"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="prose prose-invert max-w-none">
                    <pre className="whitespace-pre-wrap text-slate-300 font-sans text-sm leading-relaxed bg-slate-950 p-6 rounded-2xl border border-white/5">
                      {analysis}
                    </pre>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Actions */}
            {currentImage && !loading && (
              <div className="flex gap-4">
                <button
                  onClick={() => {
                    const link = document.createElement('a');
                    link.href = currentImage;
                    link.download = `clemwin-${Date.now()}.png`;
                    link.click();
                  }}
                  className="flex-1 py-4 bg-indigo-600 hover:bg-indigo-500 rounded-2xl text-xs font-black tracking-[0.2em] shadow-xl active:scale-95 transition-all"
                >
                  EXPORT DESIGN
                </button>
                <button
                  onClick={() => {
                    setCurrentImage(null);
                    setAnalysis(null);
                    setSelectionPoint(null);
                  }}
                  className="p-4 bg-slate-800 hover:bg-red-500/20 hover:text-red-400 rounded-2xl transition-all border border-white/5"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              </div>
            )}
          </div>

          {/* Controls Sidebar */}
          <div className="lg:col-span-4 space-y-6">
            <div className="bg-slate-900 rounded-[2rem] p-8 border border-white/5 shadow-xl relative overflow-hidden">
              <div className="absolute -top-12 -right-12 w-32 h-32 bg-indigo-600/10 blur-[80px] rounded-full"></div>

              <div className="relative">
                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-indigo-400 block mb-4 flex items-center gap-2">
                  <Wand2 className="w-3 h-3" />
                  {view === 'lab'
                    ? 'Vision Prompt'
                    : view === 'manual'
                    ? 'Selective Instruction'
                    : 'Analysis Panel'}
                </label>

                {view === 'analysis' ? (
                  <div className="space-y-4">
                    <p className="text-xs text-slate-400 font-medium leading-relaxed">
                      Detailed AI breakdown of the current scene elements,
                      lighting, and composition.
                    </p>
                    <button
                      onClick={analyzeImage}
                      disabled={isAnalyzing || !currentImage}
                      className="w-full py-4 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 rounded-2xl font-black text-[10px] uppercase tracking-widest transition-all"
                    >
                      {isAnalyzing
                        ? 'Analyzing Elements...'
                        : 'Refresh Analysis'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-6">
                    <textarea
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      placeholder={
                        view === 'lab'
                          ? 'Describe your masterpiece...'
                          : 'Instructions for the selected area...'
                      }
                      className="w-full h-44 bg-slate-950 border border-white/5 rounded-2xl p-6 text-slate-200 placeholder-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500/50 resize-none transition-all text-sm leading-relaxed"
                    />

                    <div className="flex flex-col gap-3">
                      <button
                        onClick={
                          view === 'lab'
                            ? generateImage
                            : () => manualEdit('edit')
                        }
                        disabled={loading || !prompt.trim()}
                        className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-30 rounded-2xl font-black text-[10px] uppercase tracking-widest shadow-xl flex items-center justify-center gap-3 group transition-all"
                      >
                        {loading ? (
                          <RefreshCw className="w-4 h-4 animate-spin" />
                        ) : (
                          <>
                            {view === 'lab'
                              ? 'Execute Creation'
                              : 'Apply Modification'}
                            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                          </>
                        )}
                      </button>

                      {view === 'manual' && (
                        <button
                          onClick={() => manualEdit('remove')}
                          disabled={loading}
                          className="w-full py-4 bg-slate-800 hover:bg-red-500/20 hover:text-red-400 border border-white/5 rounded-2xl font-black text-[10px] uppercase tracking-widest transition-all flex items-center justify-center gap-2"
                        >
                          <Eraser className="w-4 h-4" /> Remove Target Subject
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Error Message */}
            {error && (
              <div className="bg-red-500/10 border border-red-500/20 p-4 rounded-2xl flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                <p className="text-xs font-bold text-red-200/70">{error}</p>
              </div>
            )}

            {/* Recent Items */}
            {history.length > 0 && (
              <div className="bg-slate-900 rounded-[2rem] p-6 border border-white/5">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <History className="w-3 h-3 text-slate-500" />
                    <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                      History
                    </h4>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-2 overflow-y-auto max-h-48 pr-1 custom-scrollbar">
                  {history.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => {
                        setCurrentImage(item.url);
                        setPrompt(item.prompt);
                      }}
                      className="aspect-square rounded-xl overflow-hidden border border-slate-800 hover:border-indigo-500 transition-all active:scale-90"
                    >
                      <img
                        src={item.url}
                        alt="Hist"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; height: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #1e293b; border-radius: 10px; }
        .no-scrollbar::-webkit-scrollbar { display: none; }
        
        @keyframes wave {
          0% { transform: translateX(0) scaleY(1); }
          50% { transform: translateX(-10%) scaleY(1.1); }
          100% { transform: translateX(0) scaleY(1); }
        }
        .animate-wave {
          animation: wave 4s ease-in-out infinite;
          transform-origin: bottom;
        }
      `}</style>
    </div>
  );
}
