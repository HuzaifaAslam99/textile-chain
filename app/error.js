"use client";
export default function Error({ error, reset }) {
  const msg = error?.message || "";
  const config = /MONGODB_URI|LEDGER_KEY/.test(msg);
  const db = /Mongo|ServerSelection|querySrv|ECONNREFUSED|ENOTFOUND|ETIMEOUT|whitelist/i.test(msg);
  return (
    <div className="page narrow">
      <section className="panel">
        <h1>This page couldn't load</h1>
        {config ? <p className="muted">{msg}</p> : db ? (
          <>
            <p className="muted">The app couldn't reach the database. Check that:</p>
            <ul className="muted">
              <li>this computer is connected to the internet;</li>
              <li>its current IP address is listed under Network Access in MongoDB Atlas (it changes when the router restarts);</li>
              <li>the network allows port 27017. Some university and office Wi-Fi blocks it, so try a phone hotspot.</li>
            </ul>
          </>
        ) : <p className="muted">The server couldn't finish the request. Try again, and check the terminal running the app if it keeps happening.</p>}
        <button onClick={reset}>Try again</button>
      </section>
    </div>
  );
}
