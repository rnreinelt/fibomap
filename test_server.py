import json, threading, unittest, urllib.request, urllib.error
from fake_mt5 import FakeMT5
from server import Bridge, Refused, make_server


def order(**kw):
    return {"id": "1", "symbol": "WINSIM", "side": "buy", "price": 100003, "sl": 99800, "tp": 100400, "volume": 1, **kw}


def bridge(**kw):
    mode = kw.pop("mode", 0)
    m = FakeMT5(mode)
    m.base = [(0, 180000, 180005, 179995, 180000)]
    return Bridge(m, **kw)


class Orders(unittest.TestCase):
    def test_pending_order_rounded_to_tick_with_stop(self):
        b = bridge()
        b.order(order())
        o = b.mt5.orders[0]
        self.assertEqual((o.price_open, o.sl, o.tp, o.type), (100005, 99800, 100400, b.mt5.ORDER_TYPE_BUY_LIMIT))

    def test_stop_order_when_above_market(self):
        b = bridge()
        b.order(order(price=190000, sl=189000, tp=191000))
        self.assertEqual(b.mt5.orders[0].type, b.mt5.ORDER_TYPE_BUY_STOP)

    def test_refusals(self):
        for bad in (order(sl=0), order(sl=100500), order(volume=2), order(volume=0.5), order(price="nan"), order(side="x")):
            b = bridge()
            with self.assertRaises(Refused):
                b.order(bad)
            self.assertEqual(b.mt5.orders, [])

    def test_real_account_blocked_unless_allowed(self):
        with self.assertRaises(Refused):
            bridge(mode=2).order(order())
        bridge(mode=2, allow_real=True).order(order())

    def test_no_duplicate_and_cancel_only_own(self):
        b = bridge()
        t = b.order(order())["ticket"]
        with self.assertRaises(Refused):
            b.order(order())
        b.mt5.orders[0].magic = 1
        with self.assertRaises(Refused):
            b.cancel({"ticket": t})


class Http(unittest.TestCase):
    def test_token_and_host_are_required(self):
        srv = make_server(bridge(), 0, "segredo")
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{srv.server_address[1]}"
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

        def code(headers):
            try:
                req = urllib.request.Request(base + "/api/order", json.dumps(order()).encode(), headers)
                return opener.open(req).status
            except urllib.error.HTTPError as e:
                return e.code

        self.assertEqual(code({}), 403)
        self.assertEqual(code({"X-Token": "segredo", "Host": "malicioso.com"}), 403)
        self.assertEqual(code({"X-Token": "segredo"}), 200)
        srv.shutdown()
        srv.server_close()


if __name__ == "__main__":
    unittest.main()
