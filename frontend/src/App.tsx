import { useEffect } from "react";
import { CartBar } from "./components/CartBar";
import { BottomNav, Header } from "./components/Header";
import { LogoMark } from "./components/Logo";
import { Modal } from "./components/Modal";
import { Toasts } from "./components/Toasts";
import { GenieDrawer } from "./genie/GenieDrawer";
import { AuthPage } from "./pages/AuthPage";
import { CheckoutPage } from "./pages/CheckoutPage";
import { HomePage } from "./pages/HomePage";
import { OrdersPage } from "./pages/OrdersPage";
import { ProfilePage } from "./pages/ProfilePage";
import { RestaurantPage } from "./pages/RestaurantPage";
import { SearchPage } from "./pages/SearchPage";
import { TrackPage } from "./pages/TrackPage";
import { useRoute, type Route } from "./router";
import { StoreProvider, useStore } from "./store";

function Page({ route }: { route: Route }) {
  switch (route.name) {
    case "search":
      return <SearchPage q={route.params.get("q") ?? ""} />;
    case "restaurant":
      return <RestaurantPage id={route.id} />;
    case "checkout":
      return <CheckoutPage />;
    case "track":
      return <TrackPage id={route.id} />;
    case "orders":
      return <OrdersPage />;
    case "profile":
      return <ProfilePage />;
    case "explore":
      return <HomePage />;
    default:
      return null; // "genie": the always-mounted Genie page below
  }
}

function Shell() {
  const route = useRoute();
  const { user, booting, replacePrompt, resolveReplace } = useStore();
  const onGenie = route.name === "genie";

  useEffect(() => {
    if (route.name !== "search") window.scrollTo({ top: 0 });
  }, [route.name, route.name === "restaurant" || route.name === "track" ? route.id : ""]);

  if (booting) {
    return (
      <div className="boot">
        <LogoMark size={56} />
      </div>
    );
  }
  if (!user) return (<><AuthPage /><Toasts /></>);

  return (
    <div className="app">
      <Header route={route} />
      {!onGenie && <main className="main" key={route.name === "restaurant" || route.name === "track" ? `${route.name}-${route.id}` : route.name}>
        <Page route={route} />
      </main>}
      <CartBar hidden={!(route.name === "explore" || route.name === "search" || route.name === "restaurant")} />
      <BottomNav route={route} />
      <GenieDrawer active={onGenie} />
      <Toasts />
      <Modal
        open={!!replacePrompt}
        onClose={() => resolveReplace(false)}
        title="Replace cart items?"
        size="sm"
        footer={
          <div className="btn-row">
            <button type="button" className="btn btn-outline" onClick={() => resolveReplace(false)}>No</button>
            <button type="button" className="btn btn-primary" onClick={() => resolveReplace(true)}>Replace</button>
          </div>
        }
      >
        <p>
          Your cart has dishes from <strong>{replacePrompt?.currentRestaurant}</strong>. Do you want to discard them and add{" "}
          <strong>{replacePrompt?.dish.name}</strong> from <strong>{replacePrompt?.dish.restaurant_name}</strong>?
        </p>
      </Modal>
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
