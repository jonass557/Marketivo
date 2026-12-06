import React, { useState, useEffect } from 'react';
import { useParams, useLocation, Link } from 'react-router-dom';
import { FileText, ArrowLeft, Loader } from 'lucide-react';
import axios from 'axios';
import API_URL from '../config/api';

const FALLBACK_PAGES = {
  about: {
    title: 'À propos de Marketivo',
    metaDescription: 'Marketplace hybride combinant produits physiques et produits digitaux instantanés.',
    content: `Marketivo est une marketplace hybride nouvelle génération conçue pour l'Afrique francophone et l'international.\n\nNotre mission est double :\n1. Permettre à chaque créateur, formateur ou entrepreneur de vendre ses produits digitaux (ebooks, formations, templates, logiciels, coachings) avec livraison automatique et instantanée.\n2. Offrir aux commerçants et importateurs une place de marché complète pour vendre leurs produits physiques avec paiement sécurisé (Mobile Money, carte bancaire, paiement à la livraison) et suivi logistique jusqu'au client.\n\nChaque paiement est protégé par notre système de séquestre jusqu'à confirmation de la livraison.`
  },
  contact: {
    title: 'Contactez-nous',
    metaDescription: 'Service client Marketivo disponible 7j/7.',
    content: `Besoin d'aide sur une commande, un retrait vendeur ou un produit digital ?\n\n• Email support : support@marketivo.com\n• Téléphone / WhatsApp : +237 6 00 00 00 00\n• Horaires : Lundi au Samedi, 08h00 - 20h00 (Douala / Yaoundé)\n\nVous pouvez également ouvrir un litige directement depuis votre espace "Mes Commandes" en cas de problème avec un achat.`
  },
  faq: {
    title: 'Foire Aux Questions (FAQ)',
    metaDescription: 'Questions fréquentes acheteurs et vendeurs.',
    content: `Comment recevoir un produit digital ?\nDès que votre paiement est confirmé, votre ebook, formation ou licence apparaît immédiatement dans "Mes Commandes > Bibliothèque Digitale" avec un lien de téléchargement sécurisé.\n\nComment fonctionne le séquestre pour les produits physiques ?\nVotre paiement est sécurisé par la plateforme et n'est libéré au vendeur qu'après confirmation de réception via votre code de livraison à 6 chiffres.\n\nComment devenir vendeur et retirer mes gains ?\nCréez votre boutique en moins de 5 minutes depuis "Devenir Vendeur". Vos revenus de ventes digitales et physiques s'accumulent dans votre Portefeuille Vendeur et vous pouvez demander un retrait Mobile Money à tout moment.`
  },
  terms: {
    title: 'Conditions Générales d\'Utilisation',
    metaDescription: 'Conditions générales de vente et d\'utilisation de la plateforme.',
    content: `L'utilisation de la plateforme Marketivo implique l'acceptation pleine et entière des présentes conditions :\n\n1. Les vendeurs s'engagent à ne publier que des produits licites et conformes à la description fournie.\n2. Les commissions de plateforme et éventuels frais de retrait sont calculés de façon transparente avant validation.\n3. En cas de litige sur une livraison ou la conformité d'un produit, l'équipe d'administration arbitre le dossier et peut procéder à un remboursement intégral ou partiel.`
  },
  privacy: {
    title: 'Politique de Confidentialité',
    metaDescription: 'Protection de vos données personnelles sur Marketivo.',
    content: `Marketivo accorde une importance primordiale à la protection de vos données personnelles.\n\nLes informations collectées (nom, email, téléphone, adresse de livraison, pièces KYC vendeurs) sont utilisées exclusivement pour le traitement des commandes, la sécurisation des paiements, la lutte contre la fraude et l'amélioration de nos services.\n\nVos identifiants de paiement Mobile Money et bancaires sont traités via des passerelles sécurisées et chiffrées.`
  }
};

const StaticPageView = ({ fixedSlug }) => {
  const { slug: paramSlug } = useParams();
  const location = useLocation();
  const pathSlug = location.pathname.replace(/^\//, '').split('/')[0];
  const slug = (fixedSlug || paramSlug || pathSlug || 'about').toLowerCase();

  const [page, setPage] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    axios.get(`${API_URL}/api/pages/${slug}`)
      .then((res) => {
        if (active) setPage(res.data);
      })
      .catch(() => {
        if (active) setPage(FALLBACK_PAGES[slug] || null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [slug]);

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader className="w-8 h-8 animate-spin text-orange-500" />
      </div>
    );
  }

  if (!page) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <FileText className="w-12 h-12 mx-auto text-gray-300 mb-3" />
        <h1 className="text-2xl font-bold text-gray-800 mb-2">Page introuvable</h1>
        <p className="text-gray-500 mb-6">Cette page n'existe pas ou n'est pas encore publiée.</p>
        <Link to="/" className="inline-flex items-center gap-2 px-5 py-2.5 bg-orange-500 text-white rounded-xl font-semibold hover:bg-orange-600">
          <ArrowLeft size={16} /> Retour à l'accueil
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-gray-50 min-h-[70vh] py-10">
      <div className="max-w-4xl mx-auto px-4">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-orange-600 mb-5">
          <ArrowLeft size={15} /> Retour à l'accueil
        </Link>
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 sm:p-10">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 mb-2">{page.title}</h1>
          {page.metaDescription && (
            <p className="text-sm text-gray-500 mb-6 pb-4 border-b border-gray-100">{page.metaDescription}</p>
          )}
          <div className="prose max-w-none text-gray-700 whitespace-pre-line leading-relaxed">
            {page.content}
          </div>
        </div>
      </div>
    </div>
  );
};

export default StaticPageView;
