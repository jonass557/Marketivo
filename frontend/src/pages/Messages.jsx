import React, { useState, useEffect, useContext } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { MessageCircle, ArrowLeft, Search, Plus, X, Users } from 'lucide-react';
import axios from 'axios';
import API_URL from '../config/api';
import AuthContext from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import RichChatWidget from '../components/RichChatWidget';

const Messages = () => {
  const { user } = useContext(AuthContext);
  const { socket, connected } = useSocket();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const vendorParam = searchParams.get('vendor');
  const recipientParam = searchParams.get('recipient');

  const [conversations, setConversations] = useState([]);
  const [activeConv, setActiveConv] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showSidebar, setShowSidebar] = useState(true);
  const [search, setSearch] = useState('');

  // Modal "Nouvelle discussion"
  const [showNewChat, setShowNewChat] = useState(false);
  const [contacts, setContacts] = useState([]);
  const [contactSearch, setContactSearch] = useState('');
  const [loadingContacts, setLoadingContacts] = useState(false);

  const myUserId = String(user?.id || user?._id || '');

  const fetchConversations = async () => {
    if (!user?.token) return;
    try {
      const { data } = await axios.get(`${API_URL}/api/chat/conversations`, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      setConversations(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Erreur conversations:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.token) {
      fetchConversations();
      const poll = setInterval(fetchConversations, 8000);
      return () => clearInterval(poll);
    }
  }, [user?.token]);

  useEffect(() => {
    if (!socket || !connected) return;
    const onNewMsg = () => fetchConversations();
    socket.on('newMessage', onNewMsg);
    return () => socket.off('newMessage', onNewMsg);
  }, [socket, connected]);

  const openConversationWithTarget = async (targetId, isVendorParam = false) => {
    if (!targetId || !user?.token) return;
    try {
      const payload = isVendorParam ? { vendorUserId: targetId, recipientId: targetId } : { recipientId: targetId };
      const { data } = await axios.post(`${API_URL}/api/chat/conversations`, payload, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      setActiveConv(data);
      setShowSidebar(false);
      setShowNewChat(false);
      fetchConversations();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Impossible d\'ouvrir cette conversation');
    }
  };

  useEffect(() => {
    const target = recipientParam || vendorParam;
    if (target && user?.token) {
      openConversationWithTarget(target, Boolean(vendorParam && !recipientParam));
    }
  }, [vendorParam, recipientParam, user?.token]);

  const openNewChatModal = async () => {
    setShowNewChat(true);
    setLoadingContacts(true);
    try {
      const { data } = await axios.get(`${API_URL}/api/chat/contacts`, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      setContacts(Array.isArray(data) ? data : []);
    } catch (_) {
      toast.error('Impossible de charger la liste des contacts');
    } finally {
      setLoadingContacts(false);
    }
  };

  const formatTime = (date) => {
    if (!date) return '';
    return new Date(date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  };

  const getOtherParticipant = (conv) => {
    if (!conv) return null;
    return conv.otherParticipant || (conv.participants || []).find((p) => String(p._id || p.id) !== myUserId) || null;
  };

  const filteredConversations = conversations.filter((conv) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    const other = getOtherParticipant(conv);
    return (
      (conv.vendor?.shopName || '').toLowerCase().includes(q) ||
      (other?.fullName || '').toLowerCase().includes(q) ||
      (conv.lastMessage?.text || '').toLowerCase().includes(q)
    );
  });

  const filteredContacts = contacts.filter((c) => {
    if (!contactSearch.trim()) return true;
    const q = contactSearch.toLowerCase();
    return (
      (c.fullName || '').toLowerCase().includes(q) ||
      (c.roleLabel || '').toLowerCase().includes(q) ||
      (c.subtitle || '').toLowerCase().includes(q)
    );
  });

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <MessageCircle size={48} className="text-gray-300 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-gray-700 mb-2">Connectez-vous pour accéder aux messages</h2>
          <Link to="/login" className="inline-block bg-orange-500 text-white px-6 py-2.5 rounded-xl hover:bg-orange-600 font-bold">
            Se connecter
          </Link>
        </div>
      </div>
    );
  }

  const activeOther = getOtherParticipant(activeConv);
  const activeRecipientId = activeOther?._id || activeOther?.id || '';
  const activeDisplayName = activeConv?.vendor?.shopName || activeOther?.fullName || 'Conversation';
  const activeSubtitle = activeOther?.role
    ? `${activeOther.fullName || ''} • ${activeOther.role}`
    : 'Messagerie directe • Audio & Vidéo';

  return (
    <div className="container mx-auto px-0 sm:px-4 py-0 sm:py-4">
      <div
        className="bg-white rounded-none sm:rounded-2xl shadow-sm border-0 sm:border overflow-hidden"
        style={{ height: 'calc(100vh - 180px)', minHeight: '540px' }}
      >
        <div className="flex h-full">
          {/* Sidebar Conversations */}
          <div className={`${showSidebar ? 'flex' : 'hidden'} md:flex flex-col w-full md:w-80 lg:w-96 border-r`}>
            <div className="p-4 border-b flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                <MessageCircle size={20} className="text-orange-500" /> Messagerie
              </h2>
              <button
                type="button"
                onClick={openNewChatModal}
                className="px-3 py-1.5 bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold rounded-xl flex items-center gap-1 shadow-sm"
              >
                <Plus size={14} /> Nouveau
              </button>
            </div>

            <div className="p-3 border-b">
              <div className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher une discussion..."
                  className="w-full pl-9 pr-3 py-2 bg-gray-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              {loading ? (
                <div className="flex justify-center py-8">
                  <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-orange-500" />
                </div>
              ) : filteredConversations.length === 0 ? (
                <div className="text-center py-12 px-4 space-y-3">
                  <MessageCircle size={40} className="text-gray-300 mx-auto" />
                  <p className="text-gray-500 text-sm font-medium">Aucune conversation</p>
                  <button
                    type="button"
                    onClick={openNewChatModal}
                    className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Users size={14} /> Démarrer une discussion
                  </button>
                </div>
              ) : (
                filteredConversations.map((conv) => {
                  const other = getOtherParticipant(conv);
                  const convId = conv._id || conv.id;
                  const isActive = activeConv && String(activeConv._id || activeConv.id) === String(convId);
                  const unread = conv.unreadCount || 0;

                  return (
                    <button
                      key={convId}
                      type="button"
                      onClick={() => {
                        setActiveConv(conv);
                        setShowSidebar(false);
                      }}
                      className={`w-full flex items-center gap-3 p-3 hover:bg-gray-50 transition-colors text-left border-b border-gray-50 ${
                        isActive ? 'bg-orange-50 border-r-2 border-orange-500' : ''
                      }`}
                    >
                      <div className="relative flex-shrink-0">
                        {conv.vendor?.logo ? (
                          <img src={conv.vendor.logo} alt="" className="w-11 h-11 rounded-xl object-cover" />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-orange-100 flex items-center justify-center">
                            <span className="text-orange-600 font-bold text-base">
                              {(conv.vendor?.shopName || other?.fullName || '?').charAt(0).toUpperCase()}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-center">
                          <h4 className={`text-sm truncate ${unread > 0 ? 'font-bold text-gray-900' : 'font-semibold text-gray-700'}`}>
                            {conv.vendor?.shopName || other?.fullName || 'Conversation'}
                          </h4>
                          <span className="text-[11px] text-gray-400 flex-shrink-0 ml-2">
                            {formatTime(conv.lastMessage?.createdAt || conv.updatedAt)}
                          </span>
                        </div>
                        <div className="flex justify-between items-center mt-0.5">
                          <p className={`text-xs truncate ${unread > 0 ? 'text-gray-800 font-semibold' : 'text-gray-500'}`}>
                            {conv.lastMessage?.text || 'Démarrer la conversation'}
                          </p>
                          {unread > 0 && (
                            <span className="w-5 h-5 bg-orange-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center flex-shrink-0 ml-2">
                              {unread > 9 ? '9+' : unread}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Zone Chat active */}
          <div className={`${!showSidebar ? 'flex' : 'hidden'} md:flex flex-col flex-1 min-w-0`}>
            {activeConv ? (
              <div className="flex flex-col h-full">
                <div className="md:hidden px-3 py-2 bg-gray-100 border-b flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSidebar(true)}
                    className="p-1.5 hover:bg-gray-200 rounded-lg text-gray-700 flex items-center gap-1 text-xs font-bold"
                  >
                    <ArrowLeft size={16} /> Discussions
                  </button>
                </div>
                <div className="flex-1 min-h-0">
                  <RichChatWidget
                    key={activeConv._id || activeConv.id}
                    embedded
                    conversationId={activeConv._id || activeConv.id}
                    recipientId={activeRecipientId}
                    recipientName={activeDisplayName}
                    recipientSubtitle={activeSubtitle}
                    onMessageSent={fetchConversations}
                  />
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-gray-400 p-6 text-center space-y-3">
                <MessageCircle size={56} className="text-gray-200" />
                <p className="text-base font-bold text-gray-600">Sélectionnez une conversation</p>
                <p className="text-xs text-gray-400 max-w-sm">
                  Envoyez des messages, émojis, messages vocaux ou passez des appels audio &amp; vidéo avec les vendeurs, transitaires, livreurs et le support.
                </p>
                <button
                  type="button"
                  onClick={openNewChatModal}
                  className="px-5 py-2.5 bg-orange-500 hover:bg-orange-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow"
                >
                  <Plus size={15} /> Nouvelle discussion
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal Nouvelle Discussion */}
      {showNewChat && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh]">
            <div className="px-4 py-3 bg-orange-500 text-white flex items-center justify-between">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <Users size={16} /> Démarrer une nouvelle discussion
              </h3>
              <button type="button" onClick={() => setShowNewChat(false)} className="p-1 hover:bg-white/20 rounded-lg">
                <X size={16} />
              </button>
            </div>
            <div className="p-3 border-b">
              <input
                type="text"
                value={contactSearch}
                onChange={(e) => setContactSearch(e.target.value)}
                placeholder="Rechercher un vendeur, transitaire, livreur, admin..."
                className="w-full px-3 py-2 bg-gray-100 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <div className="flex-1 overflow-y-auto divide-y">
              {loadingContacts ? (
                <div className="py-8 text-center text-xs text-gray-400">Chargement des contacts...</div>
              ) : filteredContacts.length === 0 ? (
                <div className="py-8 text-center text-xs text-gray-400">Aucun contact trouvé.</div>
              ) : (
                filteredContacts.map((c) => (
                  <button
                    key={c.userId}
                    type="button"
                    onClick={() => openConversationWithTarget(c.userId)}
                    className="w-full text-left px-4 py-3 hover:bg-orange-50 flex items-center justify-between gap-2 transition"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-gray-800 truncate">{c.fullName}</p>
                      <p className="text-[11px] text-gray-500 truncate">{c.subtitle}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-700 flex-shrink-0">
                      {c.roleLabel}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Messages;
