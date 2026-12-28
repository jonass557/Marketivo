import React, { useState, useEffect, useContext, useRef, useCallback } from 'react';
import {
  X, Send, Mic, Square, Phone, Video, Smile, Trash2,
  Loader, Volume2, MessageCircle, Paperclip
} from 'lucide-react';
import axios from 'axios';
import API_URL, { BACKEND_DIRECT_URL } from '../config/api';
import AuthContext from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';

export const CHAT_EMOJI_LIST = [
  '😀', '😂', '😍', '😊', '🙏', '👍', '👏', '🔥',
  '✅', '💯', '🎉', '❤️', '📦', '🚚', '✈️', '🚢',
  '💰', '💳', '📞', '📍', '⏰', '🤝', '⭐', '👌'
];

export const resolveChatMediaUrl = (rawUrl) => {
  if (!rawUrl) return '';
  const url = typeof rawUrl === 'string' ? rawUrl : (rawUrl.url || '');
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }
  const base = API_URL || BACKEND_DIRECT_URL;
  return `${base}${url.startsWith('/') ? '' : '/'}${url}`;
};

const RichChatWidget = ({
  isOpen = false,
  embedded = false,
  onClose,
  conversationId: initialConversationId = null,
  recipientId,
  recipientName = 'Contact',
  recipientSubtitle = '',
  productId = null,
  productName = '',
  onMessageSent
}) => {
  const { user } = useContext(AuthContext);
  const { socket, connected, startCall, callState } = useSocket();
  const toast = useToast();

  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);

  // Enregistrement vocal
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recordSecondsRef = useRef(0);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const messagesEndRef = useRef(null);

  const myUserId = String(user?.id || user?._id || '');
  const activeVisible = embedded || isOpen;

  const activeConvId = conversation?._id || conversation?.id || initialConversationId;
  const resolvedRecipientId =
    recipientId ||
    conversation?.otherParticipant?._id ||
    conversation?.otherParticipant?.id ||
    conversation?.participants?.find((p) => String(p._id || p.id) !== myUserId)?._id ||
    '';

  const loadMessages = useCallback(async (convId, silent = false) => {
    if (!convId || !user?.token) return;
    try {
      if (!silent) setLoading(true);
      const { data: msgRes } = await axios.get(`${API_URL}/api/chat/conversations/${convId}/messages`, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      setMessages(msgRes.messages || []);
    } catch (err) {
      if (!silent) toast.error(err.response?.data?.message || 'Impossible de charger les messages');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [user?.token]);

  // Charger ou créer la conversation à l'ouverture
  useEffect(() => {
    if (!activeVisible || !user?.token) return;
    if (!initialConversationId && !recipientId) return;

    let cancelled = false;
    const initChat = async () => {
      try {
        setLoading(true);
        if (initialConversationId) {
          setConversation({ _id: initialConversationId, id: initialConversationId });
          await loadMessages(initialConversationId, true);
        } else if (recipientId) {
          const { data: conv } = await axios.post(
            `${API_URL}/api/chat/conversations`,
            { recipientId, productId: productId || undefined },
            { headers: { Authorization: `Bearer ${user.token}` } }
          );
          if (cancelled) return;
          setConversation(conv);
          const convId = conv._id || conv.id;
          await loadMessages(convId, true);
        }
      } catch (err) {
        if (!cancelled) toast.error(err.response?.data?.message || 'Impossible d\'ouvrir la discussion');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    initChat();
    return () => { cancelled = true; };
  }, [activeVisible, initialConversationId, recipientId, productId, user?.token]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Listeners Socket.io temps réel + Polling de secours toutes les 3,5 secondes
  useEffect(() => {
    if (!activeVisible || !activeConvId || !user?.token) return;

    if (socket && connected) {
      socket.emit('joinConversation', activeConvId);
    }

    const onNewMessage = (msg) => {
      const msgConvId = String(msg.conversationId || msg.conversation || '');
      if (msgConvId === String(activeConvId)) {
        setMessages((prev) =>
          prev.some((m) => String(m._id || m.id) === String(msg._id || msg.id)) ? prev : [...prev, msg]
        );
      }
    };

    if (socket) {
      socket.on('newMessage', onNewMessage);
    }

    const pollTimer = setInterval(() => {
      loadMessages(activeConvId, true);
    }, 3500);

    return () => {
      clearInterval(pollTimer);
      if (socket) {
        socket.emit('leaveConversation', activeConvId);
        socket.off('newMessage', onNewMessage);
      }
    };
  }, [socket, connected, activeVisible, activeConvId, user?.token, loadMessages]);

  const sendPayload = async (payload) => {
    if (!activeConvId || !user?.token) {
      toast.error('Conversation non prête, veuillez réessayer.');
      return;
    }
    setSending(true);
    try {
      const { data } = await axios.post(
        `${API_URL}/api/chat/conversations/${activeConvId}/messages`,
        payload,
        { headers: { Authorization: `Bearer ${user.token}` } }
      );
      setMessages((prev) =>
        prev.some((m) => String(m._id || m.id) === String(data._id || data.id)) ? prev : [...prev, data]
      );
      onMessageSent?.(data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de l\'envoi du message');
    } finally {
      setSending(false);
    }
  };

  const handleSendText = async (e) => {
    e?.preventDefault();
    if (!text.trim() || sending) return;
    const msg = text.trim();
    setText('');
    setShowEmojis(false);
    await sendPayload({ text: msg, type: 'text' });
  };

  // Suppression UNIQUEMENT POUR MOI
  const handleDeleteForMe = async (msgId) => {
    try {
      await axios.delete(`${API_URL}/api/chat/messages/${msgId}`, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      setMessages((prev) => prev.filter((m) => String(m._id || m.id) !== String(msgId)));
      toast.success('Message supprimé uniquement pour vous');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Impossible de supprimer ce message');
    }
  };

  // Upload d'une pièce jointe (image / fichier)
  const handleAttachFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user?.token) return;
    try {
      setUploadingFile(true);
      const fd = new FormData();
      fd.append('file', file);
      const { data: up } = await axios.post(`${API_URL}/api/upload/file`, fd, {
        headers: { Authorization: `Bearer ${user.token}` },
        timeout: 0
      });
      const fileUrl = up?.fileUrl || up?.url || up?.secure_url;
      if (fileUrl) {
        const isImg = file.type.startsWith('image/');
        const isAudio = file.type.startsWith('audio/');
        await sendPayload({
          text: isImg || isAudio ? '' : file.name,
          type: isImg ? 'image' : (isAudio ? 'audio' : 'file'),
          attachment: { url: fileUrl, type: isImg ? 'image' : (isAudio ? 'audio' : 'file') }
        });
      }
    } catch (_) {
      toast.error('Échec d\'envoi de la pièce jointe');
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  // Enregistrement vocal via MediaRecorder
  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast.error('Enregistrement vocal non supporté par ce navigateur (HTTPS requis).');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];
      recordSecondsRef.current = 0;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(recordTimerRef.current);
        const dur = Math.max(1, recordSecondsRef.current);
        setRecordSeconds(0);
        recordSecondsRef.current = 0;
        setRecording(false);

        const finalType = mimeType || 'audio/webm';
        const ext = finalType.includes('mp4') ? 'm4a' : (finalType.includes('ogg') ? 'ogg' : 'webm');
        const blob = new Blob(audioChunksRef.current, { type: finalType });
        if (blob.size < 200) return;

        try {
          setSending(true);
          const fd = new FormData();
          fd.append('file', blob, `voice_${Date.now()}.${ext}`);
          const { data: up } = await axios.post(`${API_URL}/api/upload/file`, fd, {
            headers: { Authorization: `Bearer ${user.token}` },
            timeout: 0
          });
          const audioUrl = up?.fileUrl || up?.url || up?.secure_url;
          if (audioUrl) {
            await sendPayload({
              text: '',
              type: 'audio',
              audioDuration: dur,
              attachment: { url: audioUrl, type: 'audio' }
            });
          } else {
            toast.error('URL audio non reçue');
          }
        } catch (err) {
          toast.error('Échec d\'envoi du message vocal');
        } finally {
          setSending(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = setInterval(() => {
        recordSecondsRef.current += 1;
        setRecordSeconds(recordSecondsRef.current);
      }, 1000);
    } catch (_) {
      toast.error('Accès au microphone refusé ou indisponible.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  // Lancer un appel Audio ou Vidéo via le contexte global WebRTC
  const handleStartCall = async (type) => {
    if (!resolvedRecipientId) {
      toast.error('Destinataire introuvable pour l\'appel.');
      return;
    }
    try {
      await startCall({
        toUserId: resolvedRecipientId,
        toName: recipientName,
        type,
        conversationId: activeConvId
      });
      await sendPayload({
        text: type === 'video' ? '📹 Appel vidéo démarré' : '📞 Appel audio démarré',
        type: 'call_log'
      });
    } catch (err) {
      toast.error(err.message || 'Impossible de démarrer l\'appel');
    }
  };

  if (!activeVisible) return null;

  const panelContent = (
    <div className={embedded ? 'flex flex-col h-full bg-white' : 'bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]'}>
      {/* En-tête */}
      <div className="px-4 py-3 bg-gradient-to-r from-orange-600 to-orange-500 text-white flex items-center justify-between gap-2 flex-shrink-0">
        <div className="min-w-0">
          <h3 className="font-bold text-sm flex items-center gap-2 truncate">
            <MessageCircle size={17} /> {recipientName}
          </h3>
          <p className="text-[11px] text-orange-100 truncate">
            {recipientSubtitle || (productName ? `Produit : ${productName}` : 'Messagerie directe • Audio & Vidéo')}
          </p>
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button
            type="button"
            onClick={() => handleStartCall('audio')}
            disabled={callState !== 'idle' || !resolvedRecipientId}
            className="p-2 rounded-xl bg-white/20 hover:bg-white/30 transition disabled:opacity-50"
            title="Appel audio"
          >
            <Phone size={16} />
          </button>
          <button
            type="button"
            onClick={() => handleStartCall('video')}
            disabled={callState !== 'idle' || !resolvedRecipientId}
            className="p-2 rounded-xl bg-white/20 hover:bg-white/30 transition disabled:opacity-50"
            title="Appel vidéo"
          >
            <Video size={16} />
          </button>
          {!embedded && (
            <button
              type="button"
              onClick={() => onClose?.()}
              className="p-2 rounded-xl bg-white/20 hover:bg-white/30 transition"
              title="Fermer"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Liste des messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50 min-h-[260px]">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-gray-400">
            <Loader size={22} className="animate-spin" />
          </div>
        ) : messages.length === 0 ? (
          <div className="text-center py-12 text-xs text-gray-400 space-y-1">
            <MessageCircle size={32} className="mx-auto text-gray-300" />
            <p>Démarrez la discussion avec {recipientName}.</p>
            <p className="text-[11px]">Textes, émojis, messages vocaux et appels audio/vidéo disponibles.</p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const msgId = msg._id || msg.id;
            const senderId = String(msg.sender?._id || msg.sender?.id || msg.sender || '');
            const isMine = senderId === myUserId;
            const mediaUrl = resolveChatMediaUrl(msg.attachment);
            const isAudio = msg.type === 'audio' || msg.attachment?.type === 'audio';
            const isImage = msg.type === 'image' || msg.attachment?.type === 'image';

            return (
              <div key={msgId || idx} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                <div className={`group relative max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs shadow-sm ${
                  isMine ? 'bg-orange-500 text-white rounded-br-sm' : 'bg-white text-gray-800 border border-gray-200 rounded-bl-sm'
                }`}>
                  {!isMine && msg.sender?.fullName && (
                    <p className="text-[10px] font-bold text-orange-600 mb-0.5">{msg.sender.fullName}</p>
                  )}

                  {isAudio && mediaUrl ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <Volume2 size={14} /> Message vocal {msg.audioDuration ? `(${msg.audioDuration}s)` : ''}
                      </div>
                      <audio controls src={mediaUrl} className="h-8 max-w-[230px]" />
                    </div>
                  ) : isImage && mediaUrl ? (
                    <div className="space-y-1.5">
                      <a href={mediaUrl} target="_blank" rel="noopener noreferrer">
                        <img src={mediaUrl} alt="Image" className="max-h-48 rounded-xl object-cover" />
                      </a>
                      {msg.text && <p className="whitespace-pre-wrap break-words">{msg.text}</p>}
                    </div>
                  ) : mediaUrl ? (
                    <div className="space-y-1">
                      <a href={mediaUrl} target="_blank" rel="noopener noreferrer" className="underline font-bold flex items-center gap-1">
                        📎 {msg.text || 'Télécharger le fichier'}
                      </a>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap break-words leading-relaxed">{msg.text}</p>
                  )}

                  <div className={`flex items-center justify-between gap-3 mt-1.5 text-[10px] ${isMine ? 'text-orange-100' : 'text-gray-400'}`}>
                    <span>
                      {msg.createdAt ? new Date(msg.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : ''}
                    </span>
                    {msgId && (
                      <button
                        type="button"
                        onClick={() => handleDeleteForMe(msgId)}
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded transition ${
                          isMine ? 'hover:bg-white/20 text-white/90' : 'hover:bg-red-50 text-gray-400 hover:text-red-600'
                        }`}
                        title="Supprimer uniquement pour moi"
                      >
                        <Trash2 size={11} />
                        <span className="text-[9px] hidden sm:inline">Pour moi</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Sélecteur d'émojis */}
      {showEmojis && (
        <div className="px-3 py-2 bg-white border-t border-gray-100 flex flex-wrap gap-1.5">
          {CHAT_EMOJI_LIST.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => setText((prev) => `${prev}${em}`)}
              className="w-8 h-8 rounded-lg hover:bg-orange-50 text-lg flex items-center justify-center transition"
            >
              {em}
            </button>
          ))}
        </div>
      )}

      {/* Barre de saisie (Émojis + Fichier + Vocal + Texte + Envoyer) */}
      <form onSubmit={handleSendText} className="p-3 bg-white border-t border-gray-200 flex items-center gap-1.5 flex-shrink-0">
        <button
          type="button"
          onClick={() => setShowEmojis((p) => !p)}
          className={`p-2 rounded-xl transition ${showEmojis ? 'bg-orange-100 text-orange-600' : 'text-gray-500 hover:bg-gray-100'}`}
          title="Ajouter un émoji"
        >
          <Smile size={18} />
        </button>

        <label
          className="p-2 rounded-xl text-gray-500 hover:bg-gray-100 cursor-pointer transition"
          title="Envoyer une photo ou un fichier"
        >
          {uploadingFile ? <Loader size={18} className="animate-spin text-orange-500" /> : <Paperclip size={18} />}
          <input type="file" className="hidden" onChange={handleAttachFile} disabled={uploadingFile || sending} />
        </label>

        {recording ? (
          <div className="flex-1 flex items-center justify-between px-3 py-2 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-bold">
            <span className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse" />
              Enregistrement vocal... {recordSeconds}s
            </span>
            <button
              type="button"
              onClick={stopRecording}
              className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white rounded-lg flex items-center gap-1 text-[11px]"
            >
              <Square size={11} /> Envoyer
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={startRecording}
              disabled={sending}
              className="p-2 rounded-xl text-gray-500 hover:bg-red-50 hover:text-red-600 transition"
              title="Envoyer un message vocal"
            >
              <Mic size={18} />
            </button>

            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Écrire un message..."
              className="flex-1 px-3 py-2 bg-gray-100 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
            />

            <button
              type="submit"
              disabled={!text.trim() || sending}
              className="p-2.5 bg-orange-500 hover:bg-orange-600 text-white rounded-xl disabled:opacity-50 transition"
              title="Envoyer"
            >
              {sending ? <Loader size={16} className="animate-spin" /> : <Send size={16} />}
            </button>
          </>
        )}
      </form>
    </div>
  );

  if (embedded) return panelContent;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      {panelContent}
    </div>
  );
};

export default RichChatWidget;
