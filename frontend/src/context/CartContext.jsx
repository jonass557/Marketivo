import { createContext, useState, useEffect, useContext } from 'react';
import AuthContext from './AuthContext';

const CartContext = createContext();

const getScopedCartKey = (user) => {
  const uid = user?.id || user?._id;
  return uid ? `marketivo_cart_${uid}` : 'marketivo_cart_guest';
};

export const CartProvider = ({ children }) => {
  const { user } = useContext(AuthContext);
  const storageKey = getScopedCartKey(user);

  const [cartItems, setCartItems] = useState([]);
  const [cartCount, setCartCount] = useState(0);
  const [cartTotal, setCartTotal] = useState(0);
  const [hydratedKey, setHydratedKey] = useState(null);

  // Charger strictement le panier isolé de l'utilisateur courant à chaque changement d'utilisateur
  useEffect(() => {
    try {
      // Nettoyer l'ancienne clé globale non isolée pour empêcher toute fuite inter-utilisateurs
      if (localStorage.getItem('cart')) {
        localStorage.removeItem('cart');
      }
      const storedCart = localStorage.getItem(storageKey);
      const parsed = storedCart ? JSON.parse(storedCart) : [];
      setCartItems(Array.isArray(parsed) ? parsed : []);
    } catch (_) {
      setCartItems([]);
    }
    setHydratedKey(storageKey);
  }, [storageKey]);

  // Sauvegarder le panier dans localStorage sous la clé isolée de l'utilisateur
  useEffect(() => {
    if (hydratedKey !== storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(cartItems));
    } catch (_) {}

    const count = cartItems.reduce((total, item) => total + (item.quantity || 0), 0);
    setCartCount(count);

    const total = cartItems.reduce((sum, item) => sum + ((item.price || 0) * (item.quantity || 0)), 0);
    setCartTotal(total);
  }, [cartItems, storageKey, hydratedKey]);

  // Ajouter un produit au panier
  const addToCart = (product, quantity = 1) => {
    const itemId = product.id || product._id;
    const normalizedProduct = {
      ...product,
      id: itemId,
      _id: product._id || itemId,
    };

    setCartItems((prevItems) => {
      const existingItem = prevItems.find((item) => (item.id || item._id) === itemId);
      
      if (existingItem) {
        return prevItems.map((item) =>
          (item.id || item._id) === itemId
            ? { ...item, ...normalizedProduct, quantity: item.quantity + quantity }
            : item
        );
      }
      
      return [...prevItems, { ...normalizedProduct, quantity }];
    });
  };

  // Achat direct ("Payer maintenant") : isole exactement le produit sélectionné pour le paiement
  const buyNow = (product, quantity = 1) => {
    const itemId = product.id || product._id;
    const normalizedProduct = {
      ...product,
      id: itemId,
      _id: product._id || itemId,
      quantity
    };
    setCartItems([normalizedProduct]);
    try {
      localStorage.setItem(storageKey, JSON.stringify([normalizedProduct]));
    } catch (_) {}
  };

  // Retirer un produit du panier
  const removeFromCart = (productId) => {
    setCartItems((prevItems) => prevItems.filter((item) => item.id !== productId));
  };

  // Mettre à jour la quantité
  const updateQuantity = (productId, quantity) => {
    if (quantity <= 0) {
      removeFromCart(productId);
      return;
    }
    
    setCartItems((prevItems) =>
      prevItems.map((item) =>
        item.id === productId ? { ...item, quantity } : item
      )
    );
  };

  // Vider le panier
  const clearCart = () => {
    setCartItems([]);
  };

  return (
    <CartContext.Provider
      value={{
        cartItems,
        cartCount,
        cartTotal,
        addToCart,
        buyNow,
        removeFromCart,
        updateQuantity,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export default CartContext;
