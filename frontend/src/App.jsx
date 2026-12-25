import React, { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import { brand, previewMode } from "./brand.js";
import { Account } from "./components/Account.jsx";
import { ProductPage } from "./components/Catalog.jsx";
import { Bag } from "./components/Bag.jsx";
import { Orders, OrderConfirmation } from "./components/Orders.jsx";
import { loadCheckoutAttempt, clearCheckoutAttempt } from './checkout-attempt.js';
import { Admin } from "./components/Admin.jsx";
import { Icon, Star } from "./components/Icons.jsx";
import { PreviewAccount, PreviewBag } from "./components/Preview.jsx";
import { Modal } from "./components/Shared.jsx";
import { SiteTheme, Wordmark, Announcement, Homepage, Footer } from './components/SiteContent.jsx';
import { SitePreview } from './components/SitePreview.jsx';
import { defaultSiteSettings, normalizeSiteSettings } from '../../shared/site-settings.js';
import { HelpPage } from './components/Trust.jsx';
import { WishlistProvider, Wishlist, WishlistLink } from './components/Wishlist.jsx';
import { useVisitorTracking } from './visitor-tracking.js';

const viewFromHash = () =>
  /^#(?:product|order)\//.test(location.hash) || ["bag", "orders", "admin", "wishlist", "help"].includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : "shop";

export function App(props) {
  return new URLSearchParams(location.search).get('editorPreview') === '1' ? <SitePreview /> : <WishlistProvider><StoreApp {...props} /></WishlistProvider>;
}

function StoreApp({ recovery }) {
  const [site, setSite] = useState(defaultSiteSettings), [shippingPiastres, setShippingPiastres] = useState(null);
  useEffect(() => {
    if (!previewMode) api('/site').then(data => {
      setSite(normalizeSiteSettings(data.settings));
      setShippingPiastres(Number.isSafeInteger(data.shippingPiastres) ? data.shippingPiastres : null);
    }).catch(() => {});
  }, []);
  const [user, setUser] = useState(null),
    [ready, setReady] = useState(false),
    [cart, setCart] = useState({ items: [] }),
    [view, setView] = useState(viewFromHash),
    [account, setAccount] = useState(recovery?.mode || null),
    [notice, setNotice] = useState(""),
    [menu, setMenu] = useState(false),
    [category, setCategory] = useState("");
  const intent = useRef(loadCheckoutAttempt()),
    checkoutDraft = useRef(null),
    timer = useRef(null);
  useVisitorTracking(view, ready && !previewMode && user?.role !== 'admin' && !recovery && !account);
  function notify(message) {
    setNotice(message);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(""), 6000);
  }
  function onUser(next) {
    setUser(next);
    if (!next) {
      intent.current = null;
      clearCheckoutAttempt();
      checkoutDraft.current = null;
    }
    api("/cart").then(onCart).catch((error) => notify(error.message));
  }
  function onCart(next) {
    setCart(next);
    if (next.notice) notify(next.notice);
  }
  useEffect(() => {
    let active = true;
    api("/users/me")
      .then((data) => {
        if (active) {
          setUser(data.user);
        }
      })
      .catch(() => {})
      .finally(async () => {
        if (!active) return;
        try { const next = await api('/cart'); if (active) onCart(next); }
        catch (error) { if (active) notify(error.message); }
        finally { if (active) setReady(true); }
      });
    return () => {
      active = false;
      clearTimeout(timer.current);
    };
  }, []);
  useEffect(() => {
    const change = () => {
      const next = viewFromHash();
      setView((previous) => {
        // Footer and in-page links change the hash directly; start the new page at its top.
        if (next !== previous && next !== "shop") window.scrollTo({ top: 0 });
        return next;
      });
      setMenu(false);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    if (view !== "shop") return;
    const section = location.hash.slice(1);
    if (["collection", "lookbook", "about", "community"].includes(section))
      document.getElementById(section)?.scrollIntoView();
  }, [view]);
  function navigate(next) {
    setMenu(false);
    location.hash = next === "shop" ? "collection" : next;
    setView(next);
    if (next !== "shop") window.scrollTo({ top: 0 });
  }
  function chooseCategory(next) {
    setCategory(next);
    navigate("shop");
    requestAnimationFrame(() =>
      document.getElementById("collection")?.scrollIntoView(),
    );
  }
  const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <SiteTheme settings={site} admin={view === "admin"} shippingPiastres={shippingPiastres}>
      <a className="skip" href="#main" onClick={event => { event.preventDefault(); document.getElementById('main')?.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); }}>
        Skip to content
      </a>
      <Announcement preview={previewMode} />
      <header className="site-header">
        <div className="header-left">
          <button
            className="menu-toggle"
            aria-expanded={menu}
            aria-controls="drawer-menu"
            aria-label="Open navigation"
            onClick={() => setMenu(true)}
          >
            <Icon name="menu" size={21} />
          </button>
          <span className="header-collection-label">THE COLLECTION</span>
        </div>
        <a
          className="header-logo"
          href="#"
          onClick={() => {
            setView("shop");
            setMenu(false);
          }}
          aria-label="YOME home"
        >
          <Wordmark />
        </a>
        <div className="header-actions">
          <span className="region-label">EGYPT / EGP</span>
          <WishlistLink onClick={() => navigate('wishlist')} />
          <button
            className="account-link"
            aria-label={user ? "My account" : "Sign in"}
            onClick={() => setAccount("login")}
          >
            <Icon name="account" />
          </button>
          <button
            className="bag-link"
            onClick={() => navigate("bag")}
            aria-label={`Shopping bag, ${count} items`}
          >
            <Icon name="bag" />
            <span className="bag-count">{count}</span>
          </button>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        {view.startsWith("product/") ? (
          <ProductPage
            key={view}
            slug={view.slice(8)}
            user={user}
            cartReady={ready}
            cart={cart}
            close={() => navigate("shop")}
            signIn={() => setAccount("login")}
            onBag={onCart}
            onCheckout={() => navigate("bag")}
            open={piece => navigate("product/" + encodeURIComponent(piece.slug || piece._id))}
            notify={notify}
          />
        ) : view === "shop" ? (
          <Homepage onProduct={piece => navigate("product/" + encodeURIComponent(piece.slug || piece._id))} category={category} setCategory={setCategory} />
        ) : view === "wishlist" ? (
          <Wishlist open={piece => navigate('product/' + encodeURIComponent(piece.slug || piece._id))} goShop={() => navigate('shop')} />
        ) : view === "help" ? (
          <HelpPage goShop={() => navigate("shop")} goOrders={() => navigate("orders")} />
        ) : !ready ? (
          <p className="empty">Loading your store…</p>
        ) : previewMode && view === "bag" ? (
          <PreviewBag onBag={setCart} goShop={() => navigate("shop")} />
        ) : previewMode ? (
          <section className="empty">
            <h1>Just a first look.</h1>
            <p>
              This preview lets you explore the design and try the bag. Accounts
              and orders are available in the full store.
            </p>
            <button className="primary" onClick={() => navigate("shop")}>
              Back to the collection <Icon name="arrow" />
            </button>
          </section>
        ) : view === "bag" ? (
          <Bag
            user={user}
            signIn={() => setAccount("login")}
            onBag={onCart}
            intent={intent}
            draft={checkoutDraft}
            goShop={() => navigate("shop")}
            onOrder={(order) => {
              checkoutDraft.current = null;
              notify(`Order ${order._id.slice(-8).toUpperCase()} received. Pay on delivery.`);
              navigate("order/" + order._id);
            }}
          />
        ) : view.startsWith("order/") ? (
          <OrderConfirmation id={view.slice(6)} guest={!user} goShop={() => navigate('shop')} goOrders={() => navigate('orders')} />
        ) : view === "orders" ? (
          <Orders guest={!user} notify={notify} />
        ) : !user ? (
          <section className="empty">
            <span className="micro">YOUR YOME ACCOUNT</span>
            <h1>
              {view === "admin" ? "Studio access." : "Make yourself at home."}
            </h1>
            <p>
              Sign in to view your{" "}
              {view === "bag"
                ? "bag"
                : view === "orders"
                  ? "orders"
                  : "admin dashboard with a verified admin account"}
              .
            </p>
            <button className="primary" onClick={() => setAccount("login")}>
              Sign in <Icon name="arrow" />
            </button>
          </section>
        ) : user.role === "admin" ? (
          <Admin notify={notify} onPublish={setSite} />
        ) : (
          <p className="empty">Admin access required.</p>
        )}
      </main>
      <Footer openAccount={() => setAccount(user ? "login" : "register")} />
      {menu && (
        <Modal title="EXPLORE YOME" close={() => setMenu(false)} drawer>
          <Wordmark />
          <nav
            className="drawer-navigation"
            id="drawer-menu"
            aria-label="Main navigation"
          >
            <a
              href="#collection"
              onClick={() => {
                setCategory("");
                setMenu(false);
              }}
            >
              Shop all <Icon name="arrow" />
            </a>
            {[
              ["t-shirts", "T-shirts"],
              ["hoodies", "Hoodies"],
              ["pants", "Pants"],
              ["accessories", "Accessories"],
            ].map(([value, label]) => (
              <button key={value} onClick={() => chooseCategory(value)}>
                {label}
                <Icon name="arrow" />
              </button>
            ))}
            <a href="#lookbook" onClick={() => setMenu(false)}>
              Lookbook <Icon name="arrow" />
            </a>
            <a href="#about" onClick={() => setMenu(false)}>
              Our story <Icon name="arrow" />
            </a>
            <button onClick={() => navigate("orders")}>
              My orders <Icon name="arrow" />
            </button>
            <button onClick={() => navigate('wishlist')}>My wishlist <span aria-hidden="true">♡</span></button>
            <button onClick={() => navigate("help")}>
              Delivery, returns &amp; help <Icon name="arrow" />
            </button>
            {user?.role === "admin" && (
              <button onClick={() => navigate("admin")}>
                Studio admin <Icon name="arrow" />
              </button>
            )}
            <button
              onClick={() => {
                setMenu(false);
                setAccount("login");
              }}
            >
              {user ? "My account" : "Sign in"}
              <Icon name="account" />
            </button>
          </nav>
          <p className="drawer-note micro">YOME / WEAR YOUR OWN STORY.</p>
        </Modal>
      )}
      {account &&
        (previewMode ? (
          <PreviewAccount close={() => setAccount(null)} />
        ) : (
          <Account
            key={account}
            user={user}
            initialMode={account}
            recovery={
              ["reset", "verify-complete"].includes(account) ? recovery : null
            }
            close={() => setAccount(null)}
            onUser={onUser}
          />
        ))}
      {notice && (
        <div className="toast" role="status">
          <Icon name="check" />
          <span>{notice}</span>
          <button
            onClick={() => setNotice("")}
            aria-label="Dismiss notification"
          >
            ×
          </button>
        </div>
      )}
    </SiteTheme>
  );
}
