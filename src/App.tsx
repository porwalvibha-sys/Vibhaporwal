/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Sparkles, BookOpen, ArrowLeft, RefreshCw, Star, Info, Compass, Volume2, VolumeX, ChevronDown, Save, Library, LogIn, LogOut, Trash2, Share2, Music, Check } from 'lucide-react';
import { generateStory, generateStoryImage, type Story } from './GeminiService';
import ReactMarkdown from 'react-markdown';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { auth, db } from './lib/firebase';
import { signInWithPopup, GoogleAuthProvider, onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { collection, addDoc, query, where, getDocs, deleteDoc, doc, serverTimestamp, orderBy, onSnapshot, getDocFromServer } from 'firebase/firestore';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const INITIAL_CHARACTERS = [
  { id: 'alex', name: 'Alex the Explorer', emoji: '👦', color: 'from-sky-500/20 to-blue-500/20', accent: 'bg-sky-500', shadow: 'shadow-[0_0_40px_rgba(14,165,233,0.2)]' },
  { id: 'maya', name: 'Maya the Brave', emoji: '👧', color: 'from-rose-500/20 to-pink-500/20', accent: 'bg-rose-500', shadow: 'shadow-[0_0_40px_rgba(244,63,94,0.2)]' },
  { id: 'benny', name: 'Brave Benny', emoji: '🐰', color: 'from-indigo-500/20 to-purple-500/20', accent: 'bg-indigo-500', shadow: 'shadow-[0_0_40px_rgba(79,70,229,0.2)]' },
  { id: 'sparky', name: 'Sparky the Kind', emoji: '🐉', color: 'from-amber-400/40 to-orange-600/40', accent: 'bg-amber-400', shadow: 'shadow-[0_0_60px_rgba(251,191,36,0.4)]' },
  { id: 'luna', name: 'Luna the Wise', emoji: '🦉', color: 'from-emerald-500/20 to-teal-500/20', accent: 'bg-emerald-500', shadow: 'shadow-[0_0_40px_rgba(16,185,129,0.2)]' },
];

const COLORS = [
  { name: 'Indigo', from: 'from-indigo-500/20', to: 'to-purple-500/20', accent: 'bg-indigo-500', shadow: 'shadow-[0_0_40px_rgba(79,70,229,0.2)]' },
  { name: 'Amber', from: 'from-amber-400/40', to: 'to-orange-600/40', accent: 'bg-amber-400', shadow: 'shadow-[0_0_40px_rgba(251,191,36,0.2)]' },
  { name: 'Emerald', from: 'from-emerald-500/20', to: 'to-teal-500/20', accent: 'bg-emerald-500', shadow: 'shadow-[0_0_40px_rgba(16,185,129,0.2)]' },
  { name: 'Rose', from: 'from-rose-500/20', to: 'to-pink-500/20', accent: 'bg-rose-500', shadow: 'shadow-[0_0_40px_rgba(244,63,94,0.2)]' },
  { name: 'Sky', from: 'from-sky-500/20', to: 'to-blue-500/20', accent: 'bg-sky-500', shadow: 'shadow-[0_0_40px_rgba(14,165,233,0.2)]' },
];

const VALUES = [
  'Helping Others',
  'Telling the Truth',
  'Being Brave',
  'Sharing Snacks',
];

const SETTINGS = [
  'Enchanted Forest',
  'Space Station',
  'Underwater Kingdom',
  'Candy Land',
];

const THEMES = [
  { name: 'Fantasy Magic', icon: '🪄' },
  { name: 'Galactic Sci-Fi', icon: '🚀' },
  { name: 'Cozy Mystery', icon: '🔍' },
  { name: 'Superhero Adventure', icon: '🧤' },
  { name: 'Fairy Tale', icon: '🏰' },
];

export default function App() {
  const [characters, setCharacters] = useState(INITIAL_CHARACTERS);
  const [selectedCharacter, setSelectedCharacter] = useState(INITIAL_CHARACTERS[1]);
  const [selectedValue, setSelectedValue] = useState(VALUES[0]);
  const [selectedSetting, setSelectedSetting] = useState(SETTINGS[0]);
  const [selectedTheme, setSelectedTheme] = useState(THEMES[0].name);
  const [isGenerating, setIsGenerating] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState<'text' | 'image' | 'none'>('none');
  const [story, setStory] = useState<Story | null>(null);
  const [storyImage, setStoryImage] = useState<string | null>(null);

  // For tracking the latest generation to avoid race conditions with image loading
  const [generationId, setGenerationId] = useState(0);

  // Custom Character Form State
  const [showCreator, setShowCreator] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customEmoji, setCustomEmoji] = useState('✨');
  const [customColorIdx, setCustomColorIdx] = useState(0);

  // Audio assets
  const playSound = (type: 'create' | 'select') => {
    const sounds = {
      create: 'https://assets.mixkit.co/active_storage/sfx/2568/2568-preview.mp3',
      select: 'https://cdn.pixabay.com/audio/2022/03/10/audio_c352c1e55a.mp3'
    };
    const audio = new Audio(sounds[type]);
    audio.volume = 0.4;
    audio.play().catch(e => console.log('Audio blocked:', e));
  };

  // Auth State
  const [user, setUser] = useState<User | null>(null);
  
  // Library State
  const [savedStories, setSavedStories] = useState<any[]>([]);
  const [showLibrary, setShowLibrary] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showSaveSuccess, setShowSaveSuccess] = useState(false);

  // Voice State
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceName, setSelectedVoiceName] = useState<string>('');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;

  useEffect(() => {
    const loadVoices = () => {
      if (!synth) return;
      const availableVoices = synth.getVoices();
      setVoices(availableVoices);
      if (availableVoices.length > 0 && !selectedVoiceName) {
        const defaultVoice = availableVoices.find(v => v.default) || availableVoices[0];
        setSelectedVoiceName(defaultVoice.name);
      }
    };

    loadVoices();
    if (synth) {
      synth.onvoiceschanged = loadVoices;
    }
  }, [synth, selectedVoiceName]);

  // Auth Listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
    return unsub;
  }, []);

  // Library Listener
  useEffect(() => {
    if (!user) {
      setSavedStories([]);
      return;
    }

    const q = query(
      collection(db, 'stories'),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );

    const unsub = onSnapshot(q, (snapshot) => {
      const stories = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      setSavedStories(stories);
    });

    return unsub;
  }, [user]);

  // Connection Test
  useEffect(() => {
    const testConnection = async () => {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        if (error instanceof Error && error.message.includes('the client is offline')) {
          console.error("Please check your Firebase configuration.");
        }
      }
    };
    testConnection();
  }, []);

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Login failed:", error);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setStory(null);
    setShowLibrary(false);
  };

  const handleSaveStory = async () => {
    if (!user || !story || !storyImage) return;
    setIsSaving(true);
    
    const storyData = {
      title: story.title,
      content: story.content,
      imageUrl: storyImage,
      character: selectedCharacter.name,
      value: selectedValue,
      setting: selectedSetting,
      userId: user.uid,
      createdAt: serverTimestamp()
    };

    try {
      // Basic size check for the image string (approx 800KB limit for the image part to stay under 1MB total)
      if (storyImage.length > 800000) {
        console.warn("Image is too large for database, saving story text only.");
        storyData.imageUrl = ""; // Clear image to stay within limits
      }

      await addDoc(collection(db, 'stories'), storyData);
      setShowSaveSuccess(true);
      setTimeout(() => setShowSaveSuccess(false), 3000);
    } catch (error: any) {
      console.error("Failed to save story:", error);
      
      // Retry without image if size limit hit
      if (error.message?.includes('exceeds the maximum allowed size') || error.code === 'resource-exhausted') {
        try {
          console.log("Retrying save without image...");
          await addDoc(collection(db, 'stories'), {
            ...storyData,
            imageUrl: ""
          });
        } catch (retryError) {
          console.error("Retry failed:", retryError);
        }
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteStory = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      await deleteDoc(doc(db, 'stories', id));
    } catch (error) {
      console.error("Failed to delete:", error);
    }
  };

  const handleShareStory = async () => {
    if (!story) return;
    
    const shareData = {
      title: `Magic Story: ${story.title}`,
      text: `Check out this magical story about ${selectedCharacter.name}! ✨\n\n"${story.title}"\n\nCreated on Magic Storybook.`,
      url: window.location.href
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(`${shareData.text}\n\nRead more at: ${shareData.url}`);
        alert('Story details copied to clipboard!');
      }
    } catch (err) {
      console.error('Share failed:', err);
    }
  };

  const loadSavedStory = (saved: any) => {
    setStory({
      title: saved.title,
      content: saved.content,
      imagePrompt: '' // Not needed for display
    });
    setStoryImage(saved.imageUrl);
    setShowLibrary(false);
  };

  const handleCreateStory = async () => {
    const currentId = generationId + 1;
    setGenerationId(currentId);
    
    setIsGenerating(true);
    setLoadingStatus('text');
    setStory(null);
    setStoryImage(null);
    stopSpeaking();
    
    try {
      const newStory = await generateStory(selectedCharacter.name, selectedValue, selectedSetting, selectedTheme);
      
      setStory(newStory);
      
      setLoadingStatus('image');
      setIsGenerating(false); // Move this up! Shows the story text view
      
      const imageUrl = await generateStoryImage(newStory.imagePrompt);
      
      // Safety check: only update if this is still the active generation
      setGenerationId(prev => {
        if (prev === currentId) {
          setStoryImage(imageUrl);
        }
        return prev;
      });
    } catch (error) {
      console.error("Failed to spark magic:", error);
      setIsGenerating(false);
    } finally {
      setLoadingStatus(prev => {
        setLoadingStatus('none');
        return 'none';
      });
    }
  };

  const handleAddCustomCharacter = () => {
    if (!customName.trim()) return;
    const color = COLORS[customColorIdx];
    const newChar = {
      id: `custom-${Date.now()}`,
      name: customName.trim(),
      emoji: customEmoji || '✨',
      color: `${color.from} ${color.to}`,
      accent: color.accent,
      shadow: color.shadow
    };
    setCharacters(prev => [...prev, newChar]);
    setSelectedCharacter(newChar);
    setShowCreator(false);
    setCustomName('');
    setCustomEmoji('✨');
    playSound('create');
  };

  const handleSelectCharacter = (char: typeof characters[0]) => {
    setSelectedCharacter(char);
    playSound('select');
  };

  const toggleEmoji = (emoji: string) => {
    setCustomEmoji(prev => {
      // If emoji already in there, remove it
      if (prev.includes(emoji)) {
        const next = prev.replace(emoji, '');
        return next || '✨';
      }
      // Max 3 emojis - emojis can be 2 chars in JS
      const currentCount = Array.from(prev).length;
      if (currentCount >= 3) return prev;
      return prev + emoji;
    });
  };

  const speakStory = () => {
    if (!synth || !story) {
      console.warn("Speech synthesis or story missing", { synth: !!synth, story: !!story });
      return;
    }

    // Always cancel before starting a new one to prevent hangs
    synth.cancel();

    if (isSpeaking) {
      setIsSpeaking(false);
      return;
    }

    // Clean markdown more thoroughly for better speech
    const cleanText = story.content
      .replace(/[#*_~`]/g, '')
      .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1')
      .trim();

    const utterance = new SpeechSynthesisUtterance(cleanText);
    
    // Attempt to find the selected voice
    const voice = voices.find(v => v.name === selectedVoiceName);
    if (voice) {
      utterance.voice = voice;
    } else {
      console.warn("Selected voice not found, using default");
    }

    utterance.onstart = () => {
      console.log("Speech started");
      setIsSpeaking(true);
    };

    utterance.onend = () => {
      console.log("Speech ended naturally");
      setIsSpeaking(false);
    };

    utterance.onerror = (event) => {
      console.error("SpeechSynthesisUtterance error:", event);
      setIsSpeaking(false);
    };

    synth.speak(utterance);
  };

  const stopSpeaking = () => {
    if (synth) {
      synth.cancel();
      setIsSpeaking(false);
    }
  };

  const reset = () => {
    setStory(null);
    setStoryImage(null);
    stopSpeaking();
  };

  return (
    <div className="min-h-screen bg-[#0c0a1f] text-white font-sans overflow-x-hidden relative selection:bg-indigo-500/30">
      {/* Atmospheric Background Elements */}
      <div className="fixed top-[-10%] left-[-10%] w-[40%] h-[40%] bg-purple-900/30 rounded-full blur-[120px] pointer-events-none"></div>
      <div className="fixed bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-indigo-900/20 rounded-full blur-[150px] pointer-events-none"></div>
      <div className="fixed top-[20%] right-[10%] w-[20%] h-[20%] bg-blue-500/10 rounded-full blur-[100px] pointer-events-none"></div>

      {/* Auth Bar */}
      <div className="relative z-20 flex justify-end p-4 gap-4">
        {user ? (
          <div className="flex items-center gap-4 bg-white/5 border border-white/10 px-4 py-2 rounded-full backdrop-blur-md">
            <button 
              onClick={() => setShowLibrary(!showLibrary)}
              className="flex items-center gap-2 text-indigo-200 hover:text-white transition-colors font-bold text-sm"
            >
              <Library className="w-4 h-4" /> My Stories ({savedStories.length})
            </button>
            <div className="w-[1px] h-4 bg-white/10"></div>
            <div className="flex items-center gap-2">
              <img src={user.photoURL || ''} alt="" className="w-6 h-6 rounded-full border border-indigo-400" />
              <button 
                onClick={handleLogout}
                className="text-xs font-bold text-indigo-300 hover:text-rose-400 transition-colors flex items-center gap-1"
              >
                Sign Out <LogOut className="w-3 h-3" />
              </button>
            </div>
          </div>
        ) : (
          <button 
            onClick={handleLogin}
            className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 px-6 py-2 rounded-full font-bold transition-all shadow-lg text-sm"
          >
            <LogIn className="w-4 h-4" /> Sign In to Save Stories
          </button>
        )}
      </div>

      {/* Library Sidebar Overlay */}
      <AnimatePresence>
        {showLibrary && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowLibrary(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40"
            />
            <motion.div 
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              className="fixed right-0 top-0 bottom-0 w-full max-w-md bg-[#13112b] border-l border-white/10 z-50 p-6 overflow-y-auto shadow-2xl"
            >
              <div className="flex items-center justify-between mb-8">
                <h3 className="text-2xl font-black text-indigo-100 flex items-center gap-3">
                  <Library className="w-6 h-6 text-indigo-400" /> Your Magic Library
                </h3>
                <button onClick={() => setShowLibrary(false)} className="p-2 hover:bg-white/5 rounded-lg transition-colors">
                  <ArrowLeft className="w-6 h-6 rotate-180" />
                </button>
              </div>

              {savedStories.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-[60vh] text-center opacity-50 space-y-4">
                  <BookOpen className="w-16 h-16" />
                  <p className="font-medium text-lg">Your library is empty.<br/>Create and save your first story!</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {savedStories.map((s) => (
                    <motion.div 
                      key={s.id}
                      whileHover={{ scale: 1.02 }}
                      className="group relative bg-white/5 border border-white/10 rounded-2xl overflow-hidden cursor-pointer hover:border-indigo-500/50 transition-all shadow-lg"
                      onClick={() => loadSavedStory(s)}
                    >
                      <div className="aspect-video relative overflow-hidden bg-indigo-950 flex items-center justify-center">
                        {s.imageUrl ? (
                          <img src={s.imageUrl} alt="" className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" />
                        ) : (
                          <div className="flex flex-col items-center gap-2 text-indigo-400">
                            <BookOpen className="w-8 h-8 opacity-40" />
                            <span className="text-[10px] font-bold uppercase tracking-widest opacity-60">Story Only</span>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent"></div>
                        <button 
                          onClick={(e) => handleDeleteStory(e, s.id)}
                          className="absolute top-2 right-2 p-2 bg-black/40 hover:bg-rose-500 text-white rounded-xl transition-colors opacity-0 group-hover:opacity-100 backdrop-blur-sm"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="p-4">
                        <h4 className="font-black text-white text-lg mb-1 group-hover:text-indigo-300 transition-colors">{s.title}</h4>
                        <div className="flex items-center gap-3 text-xs text-indigo-300 font-bold uppercase tracking-wider">
                          <span>{s.character}</span>
                          <span className="w-1 h-1 bg-white/20 rounded-full"></span>
                          <span>{s.setting}</span>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Main Interface */}
      <main className="relative z-10 flex flex-col items-center p-4 md:p-8 min-h-screen max-w-7xl mx-auto">
        
        <AnimatePresence mode="wait">
          {!story ? (
            <motion.div 
              key="setup"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="flex flex-col items-center w-full"
            >
              {/* Header Section */}
              <header className="text-center mb-12">
                <motion.h1 
                  className="text-5xl md:text-7xl font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-b from-white to-indigo-300 drop-shadow-lg mb-2"
                  animate={{ scale: [1, 1.02, 1] }}
                  transition={{ duration: 4, repeat: Infinity }}
                >
                  Magic Storybook
                </motion.h1>
                <p className="text-indigo-200/70 text-lg md:text-xl font-medium italic">Pick a friend to start your story!</p>
              </header>

              {/* Character Selection Grid */}
              <div className="w-full max-w-5xl px-4 mb-12">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 mb-8">
                  {characters.map((char) => (
                    <motion.div 
                      key={char.id}
                      whileHover={{ y: -10 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => handleSelectCharacter(char)}
                      className="group relative flex flex-col items-center cursor-pointer"
                    >
                      <div className={cn(
                        "w-full aspect-[4/5] bg-gradient-to-b rounded-[40px] border flex items-center justify-center relative overflow-hidden transition-all duration-300",
                        char.color,
                        selectedCharacter.id === char.id ? "border-amber-300 border-2 scale-105 ring-4 ring-amber-400/20" : "border-white/20",
                        char.shadow
                      )}>
                        <div className="absolute inset-0 bg-white/5 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                        <AnimatePresence mode="wait">
                          <motion.span 
                            key={`${char.id}-${selectedCharacter.id === char.id}`}
                            initial={selectedCharacter.id === char.id ? { scale: 0.8, opacity: 0 } : {}}
                            animate={selectedCharacter.id === char.id ? {
                              y: [0, -15, 0, -5, 0],
                              scale: [1.2, 1.4, 1.25, 1.3, 1.25],
                              rotate: [0, 10, -10, 5, -5, 0],
                              opacity: 1,
                              filter: [
                                'drop-shadow(0 0 0px rgba(255,255,255,0))',
                                'drop-shadow(0 0 20px rgba(255,255,255,0.8))',
                                'drop-shadow(0 0 10px rgba(255,255,255,0.4))'
                              ]
                            } : {
                              y: 0,
                              scale: 1.1,
                              rotate: 0,
                              opacity: 0.8,
                              filter: 'drop-shadow(0 0 0px rgba(255,255,255,0))'
                            }}
                            transition={selectedCharacter.id === char.id ? {
                              duration: 4,
                              repeat: Infinity,
                              ease: "easeInOut",
                              times: [0, 0.2, 0.5, 0.7, 0.9, 1]
                            } : {
                              duration: 0.5
                            }}
                            className={cn(
                              "text-8xl transform transition-all duration-500 inline-block",
                              selectedCharacter.id === char.id ? "z-10" : "group-hover:scale-115 group-hover:opacity-100"
                            )}
                          >
                            {char.emoji}
                          </motion.span>
                        </AnimatePresence>
                        <div className="absolute bottom-0 w-full p-4 bg-gradient-to-t from-black/80 to-transparent text-center">
                          <p className={cn(
                            "text-xl font-bold",
                            selectedCharacter.id === char.id ? "text-amber-200" : "text-white"
                          )}>{char.name}</p>
                        </div>
                      </div>
                      <motion.div 
                        layoutId="active-character-dot"
                        className={cn(
                          "mt-4 w-4 h-4 rounded-full transition-all duration-300",
                          selectedCharacter.id === char.id ? char.accent + " shadow-[0_0_20px_#fbbf24]" : "bg-white/10"
                        )} 
                      />
                    </motion.div>
                  ))}
                  
                  {!showCreator && (
                    <motion.button
                      whileHover={{ y: -10 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => setShowCreator(true)}
                      className="group relative flex flex-col items-center cursor-pointer"
                    >
                      <div className="w-full aspect-[4/5] bg-white/5 border-2 border-dashed border-white/20 rounded-[40px] flex flex-col items-center justify-center gap-4 hover:bg-white/10 transition-all shadow-xl">
                        <div className="w-16 h-16 rounded-full bg-white/10 flex items-center justify-center">
                          <Star className="w-8 h-8 text-indigo-300 group-hover:rotate-180 transition-transform duration-500" />
                        </div>
                        <p className="text-xl font-bold text-indigo-200">Create Hero</p>
                      </div>
                    </motion.button>
                  )}
                </div>

                <AnimatePresence>
                  {showCreator && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="w-full max-w-4xl mx-auto overflow-hidden bg-white/5 border border-white/10 rounded-[32px] p-8 backdrop-blur-md"
                    >
                      <div className="flex flex-col md:flex-row gap-8 items-center">
                        <div className="w-48 aspect-[4/5] rounded-[24px] border-2 border-indigo-400/50 bg-gradient-to-b from-indigo-500/10 to-purple-500/10 flex items-center justify-center relative overflow-hidden shadow-xl">
                          <span className="text-7xl">{customEmoji || '✨'}</span>
                          <div className="absolute bottom-0 w-full p-3 bg-black/40 text-center">
                             <p className="text-sm font-bold truncate">{customName || 'Hero Name'}</p>
                          </div>
                        </div>

                        <div className="flex-1 space-y-6 w-full text-left">
                          <div>
                            <label className="text-xs uppercase tracking-widest text-indigo-300 font-bold mb-2 block">Hero Name</label>
                            <input 
                              type="text" 
                              value={customName}
                              onChange={(e) => setCustomName(e.target.value)}
                              placeholder="e.g. Super Dino"
                              className="w-full bg-white/10 border border-white/20 rounded-2xl px-4 py-3 outline-none focus:border-indigo-400 transition-colors"
                            />
                          </div>

                          <div className="grid grid-cols-1 gap-4">
                            <div>
                              <label className="text-xs uppercase tracking-widest text-indigo-300 font-bold mb-2 block">Emoji Bundle (Select up to 3)</label>
                              <div className="flex flex-wrap gap-2 bg-white/5 p-4 rounded-2xl border border-white/10">
                                {['✨', '🦄', '🧙‍♂️', '🐉', '🐱', '🦊', '🦉', '🦋', '⭐', '🌈', '💎', '🎨', '🦁', '🤖', '👻', '👾', '🚀', '🍀'].map(emoji => (
                                  <button
                                    key={emoji}
                                    onClick={() => toggleEmoji(emoji)}
                                    className={cn(
                                      "text-2xl p-2 rounded-xl transition-all hover:scale-125 hover:bg-white/10",
                                      customEmoji.includes(emoji) ? "bg-indigo-500/30 scale-110 shadow-glow" : ""
                                    )}
                                  >
                                    {emoji}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div>
                              <label className="text-xs uppercase tracking-widest text-indigo-300 font-bold mb-2 block">Magic Hue</label>
                              <div className="flex gap-2 h-full items-center">
                                {COLORS.map((c, i) => (
                                  <button
                                    key={c.name}
                                    onClick={() => setCustomColorIdx(i)}
                                    className={cn(
                                      "w-8 h-8 rounded-full border-2 transition-transform",
                                      c.accent,
                                      customColorIdx === i ? "border-white scale-125 shadow-[0_0_10px_white]" : "border-transparent hover:scale-110"
                                    )}
                                  />
                                ))}
                              </div>
                            </div>
                          </div>

                          <div className="flex gap-3 pt-4">
                            <button 
                              onClick={handleAddCustomCharacter}
                              className="flex-1 px-6 py-3 bg-indigo-600 rounded-full font-bold hover:bg-indigo-500 transition-colors shadow-lg"
                            >
                              Add to Hero Team
                            </button>
                            <button 
                              onClick={() => setShowCreator(false)}
                              className="px-6 py-3 bg-white/5 border border-white/10 rounded-full font-bold hover:bg-white/10 transition-colors"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="w-full max-w-4xl space-y-6">
                <div className="bg-white/5 border border-white/10 rounded-[32px] p-6 backdrop-blur-md">
                  <h3 className="text-xs uppercase tracking-[0.3em] text-indigo-300 font-bold mb-6 text-center">Choose a Lesson for Your Story</h3>
                  <div className="flex flex-wrap justify-center gap-3">
                    {VALUES.map((val) => (
                      <button
                        key={val}
                        onClick={() => setSelectedValue(val)}
                        className={cn(
                          "px-6 py-3 rounded-full font-medium transition-all duration-300 border",
                          selectedValue === val 
                            ? "bg-amber-500 text-amber-950 border-amber-300 shadow-[0_0_20px_rgba(245,158,11,0.4)]" 
                            : "bg-white/10 border-white/20 hover:bg-white/20 text-indigo-100"
                        )}
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-white/5 border border-white/10 rounded-[32px] p-6 backdrop-blur-md">
                  <h3 className="text-xs uppercase tracking-[0.3em] text-indigo-300 font-bold mb-6 text-center">Pick a Magic Style</h3>
                  <div className="flex flex-wrap justify-center gap-3">
                    {THEMES.map((theme) => (
                      <button
                        key={theme.name}
                        onClick={() => setSelectedTheme(theme.name)}
                        className={cn(
                          "flex items-center gap-2 px-6 py-3 rounded-full font-medium transition-all duration-300 border",
                          selectedTheme === theme.name 
                            ? "bg-purple-600 text-white border-purple-300 shadow-[0_0_20px_rgba(147,51,234,0.4)]" 
                            : "bg-white/10 border-white/20 hover:bg-white/20 text-indigo-100"
                        )}
                      >
                        <span className="text-xl">{theme.icon}</span>
                        {theme.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-white/5 border border-white/10 rounded-[32px] p-6 backdrop-blur-md">
                  <h3 className="text-xs uppercase tracking-[0.3em] text-indigo-300 font-bold mb-6 text-center">Pick a Place</h3>
                  <div className="flex flex-wrap justify-center gap-3">
                    {SETTINGS.map((setting) => (
                      <button
                        key={setting}
                        onClick={() => setSelectedSetting(setting)}
                        className={cn(
                          "px-6 py-3 rounded-full font-medium transition-all duration-300 border",
                          selectedSetting === setting 
                            ? "bg-indigo-600 text-white border-indigo-400 shadow-[0_0_20px_rgba(79,70,229,0.4)]" 
                            : "bg-white/10 border-white/20 hover:bg-white/20 text-indigo-100"
                        )}
                      >
                        {setting}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-12 mb-8">
                <button 
                  disabled={isGenerating}
                  onClick={handleCreateStory}
                  className="group px-12 md:px-16 py-6 bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 disabled:from-indigo-900/50 disabled:to-pink-900/50 rounded-full text-xl md:text-2xl font-black tracking-widest uppercase shadow-[0_10px_50px_rgba(79,70,229,0.5)] border-t border-white/30 hover:brightness-110 active:scale-95 transition-all flex items-center gap-4"
                >
                  {isGenerating ? (
                    <>
                      <RefreshCw className="animate-spin" />
                      {loadingStatus === 'text' ? 'Making story...' : 'Drawing picture...'}
                    </>
                  ) : (
                    <>
                      Make Magic Story <Sparkles className="w-8 h-8 group-hover:rotate-12 transition-transform" />
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div 
              key="story-display"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.05 }}
              className="w-full max-w-4xl"
            >
              <div className="flex items-center justify-between mb-8">
                <button 
                  onClick={reset}
                  className="flex items-center gap-2 px-6 py-3 rounded-full bg-white/5 border border-white/10 hover:bg-white/10 text-indigo-200 transition-colors font-bold"
                >
                  <ArrowLeft className="w-5 h-5" /> Back to Choices
                </button>

                <div className="flex items-center gap-3">
                   <div className="relative group">
                    <div className="flex items-center gap-2 bg-white/5 border border-white/10 px-4 py-2 rounded-2xl group-hover:bg-white/10 transition-colors">
                      <Volume2 className="w-4 h-4 text-indigo-300" />
                      <select 
                        value={selectedVoiceName}
                        onChange={(e) => setSelectedVoiceName(e.target.value)}
                        className="bg-transparent text-sm font-bold text-indigo-100 outline-none cursor-pointer appearance-none pr-6"
                      >
                        {voices.map(voice => (
                          <option key={voice.name} value={voice.name} className="bg-[#1a1635] text-white">
                            {voice.name} ({voice.lang})
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 absolute right-3 pointer-events-none text-indigo-300" />
                    </div>
                  </div>

                  <button 
                    onClick={speakStory}
                    className={cn(
                      "flex items-center gap-2 px-6 py-3 rounded-full font-bold transition-all shadow-lg",
                      isSpeaking ? "bg-rose-500 hover:bg-rose-600 text-white" : "bg-amber-500 hover:bg-amber-600 text-amber-950"
                    )}
                  >
                    {isSpeaking ? <><VolumeX className="w-5 h-5" /> Stop Reading</> : <><Volume2 className="w-5 h-5" /> Read Aloud</>}
                  </button>
                </div>
              </div>

              <div className="bg-white/5 border border-white/10 rounded-[40px] overflow-hidden backdrop-blur-xl shadow-2xl">
                <div className="relative aspect-video bg-indigo-950 flex items-center justify-center">
                  {storyImage ? (
                    <img 
                      src={storyImage} 
                      alt="Story Illustration" 
                      className="w-full h-full object-cover"
                    />
                  ) : storyImage === "" ? (
                    <div className="flex flex-col items-center gap-4 text-indigo-400/60">
                      <BookOpen className="w-16 h-16 opacity-20" />
                      <p className="font-medium italic">This story lives in your imagination...</p>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-4 text-indigo-300">
                      <RefreshCw className="w-12 h-12 animate-spin opacity-50" />
                      <p className="font-medium animate-pulse">Painting your story...</p>
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#0c0a1f] to-transparent"></div>
                </div>

                <div className="p-8 md:p-12 -mt-12 relative z-10">
                  <header className="mb-8">
                    <h2 className="text-4xl md:text-5xl font-black text-white mb-4 leading-tight">
                      {story.title}
                    </h2>
                    <div className="flex flex-wrap gap-3">
                      <span className="px-4 py-1 rounded-full bg-indigo-500/20 text-indigo-300 text-sm font-bold border border-indigo-500/30 flex items-center gap-2">
                        <motion.span
                          animate={isSpeaking ? {
                            scale: [1, 1.2, 1, 1.1, 1],
                            rotate: [0, -5, 5, -5, 5, 0],
                            y: [0, -4, 0, -2, 0]
                          } : {
                            scale: [1, 1.1, 1],
                            rotate: [0, 5, -5, 0],
                            y: [0, -2, 0]
                          }}
                          transition={{
                            duration: isSpeaking ? 0.6 : 3,
                            repeat: Infinity,
                            ease: "easeInOut"
                          }}
                          className="text-xl inline-block"
                        >
                          {selectedCharacter.emoji}
                        </motion.span>
                        {selectedCharacter.name}
                      </span>
                      <span className="px-4 py-1 rounded-full bg-amber-500/20 text-amber-300 text-sm font-bold border border-amber-500/30 flex items-center gap-2">
                        <BookOpen className="w-4 h-4" /> {selectedValue}
                      </span>
                      <span className="px-4 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-sm font-bold border border-emerald-500/30 flex items-center gap-2">
                        <Compass className="w-4 h-4" /> {selectedSetting}
                      </span>
                    </div>
                  </header>

                  <div className="prose prose-invert prose-p:text-indigo-100/90 prose-p:text-lg prose-p:leading-relaxed prose-strong:text-amber-300 max-w-none">
                    <ReactMarkdown>{story.content}</ReactMarkdown>
                  </div>

                  <div className="mt-12 pt-8 border-t border-white/10 flex justify-between items-center">
                    <div className="flex items-center gap-4">
                      {user ? (
                        <button 
                          onClick={handleSaveStory}
                          disabled={isSaving || showSaveSuccess}
                          className={cn(
                            "flex items-center gap-2 px-6 py-3 rounded-full font-bold transition-all shadow-lg text-white",
                            showSaveSuccess ? "bg-emerald-500" : "bg-emerald-600 hover:bg-emerald-500",
                            (isSaving || showSaveSuccess) && "opacity-80"
                          )}
                        >
                          {isSaving ? <RefreshCw className="animate-spin w-4 h-4" /> : showSaveSuccess ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                          {isSaving ? 'Saving...' : showSaveSuccess ? 'Saved!' : 'Save Story'}
                        </button>
                      ) : (
                        <button 
                          onClick={handleLogin}
                          className="flex items-center gap-2 px-6 py-3 rounded-full bg-white/10 hover:bg-white/20 text-indigo-200 font-bold transition-all border border-white/10"
                        >
                          <LogIn className="w-4 h-4" /> Sign in to Save
                        </button>
                      )}
                      
                      <button 
                        onClick={handleShareStory}
                        className="flex items-center gap-2 px-6 py-3 rounded-full bg-blue-600 hover:bg-blue-500 text-white font-bold transition-all shadow-lg"
                      >
                        <Share2 className="w-4 h-4" /> Share
                      </button>

                      <p className="text-indigo-300/50 italic text-sm hidden lg:block">Created with magic for you ✨</p>
                    </div>
                    
                    <button 
                      onClick={handleCreateStory}
                      className="flex items-center gap-2 px-6 py-3 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white font-bold transition-all shadow-lg"
                    >
                      <RefreshCw className={cn("w-4 h-4", isGenerating && "animate-spin")} /> Another Story
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="fixed bottom-10 left-10 hidden lg:flex items-center gap-3 bg-white/5 px-4 py-2 rounded-full border border-white/10 backdrop-blur-md">
          <div className="w-8 h-8 rounded-full bg-indigo-500 flex items-center justify-center text-xs font-bold ring-2 ring-indigo-400">5</div>
          <span className="text-xs font-bold text-indigo-200 tracking-wider">MAGIC TOKENS</span>
        </div>
        
        <div className="fixed bottom-10 right-10 hidden lg:block">
          <div className="w-12 h-12 bg-white/5 rounded-2xl border border-white/10 flex items-center justify-center cursor-pointer hover:bg-white/10 transition-colors backdrop-blur-md group">
            <Info className="w-6 h-6 text-indigo-300 group-hover:scale-110 transition-transform" />
          </div>
        </div>

      </main>
    </div>
  );
}
