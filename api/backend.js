const admin = require('firebase-admin');
const Razorpay = require('razorpay');
const crypto = require('crypto');

function initFirebase() {
  if (!admin.apps.length) {
    let rawEnv = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!rawEnv) throw new Error('FIREBASE_SERVICE_ACCOUNT env variable is missing in Vercel!');
    let serviceAccount;
    try {
      serviceAccount = JSON.parse(rawEnv);
    } catch (e) {
      const cleaned = rawEnv.replace(/\n/g, '\\n').replace(/\\n\s*"/g, '\n"').replace(/{\\n/g, '{\n').replace(/\\n}/g, '\n}');
      serviceAccount = JSON.parse(cleaned);
    }
    if (serviceAccount.private_key) {
      serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
    }
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
  }
  return admin.firestore();
}

// True once this serverless instance has completed a Firestore read, so the checkout
// deadline can be tight on a warm instance and generous on a cold one.
let READS_WARM = false;

// The Firestore SDK retries RESOURCE_EXHAUSTED with backoff, which held buyers for 9 to 13
// seconds during a quota blip. Every checkout read phase runs against this instead: a cold
// instance gets room, a warm one fails in about a second, and the page shows its card at once.
const readDeadlineMs = () => (READS_WARM ? 2500 : 6000);

function deadlineAfter(ms) {
  return new Promise((_, reject) => {
    setTimeout(() => {
      const err = new Error('checkout deadline ' + ms + 'ms exceeded');
      err.deadline = true;
      reject(err);
    }, ms);
  });
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const { action } = req.query;

  try {
    const db = initFirebase();
    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID || 'missing_key',
      key_secret: process.env.RAZORPAY_KEY_SECRET || 'missing_secret'
    });

    // ====================================================
    // 0. SMART SHEET SYNC: 1 CARD PER SUBJECT + MERGE HINDI/ENGLISH + DELETE DUPLICATES
    // ====================================================
    if (action === 'sync-from-sheet' && req.method === 'POST') {
      const { items } = req.body;
      if (!Array.isArray(items) || !items.length) {
        return res.status(400).json({ error: 'No items received from Google Sheet' });
      }

      const grouped = {};
      for (const item of items) {
        const cleanCode = String(item.subjectCode || '').trim().toUpperCase();
        const mediumShort = String(item.medium || 'Hindi').trim().toLowerCase();
        const fileId = String(item.fileId || '').trim();
        const ytLink = String(item.ytLink || '').trim();

        if (!cleanCode || !fileId) continue;

        if (!grouped[cleanCode]) {
          grouped[cleanCode] = {
            subjectCode: cleanCode,
            mediums: [],
            hindiFileId: '',
            englishFileId: '',
            ytLink: '',
            hindiYtLink: '',
            englishYtLink: ''
          };
        }

        if (mediumShort.includes('eng')) {
          if (!grouped[cleanCode].mediums.includes('English Medium')) {
            grouped[cleanCode].mediums.push('English Medium');
          }
          grouped[cleanCode].englishFileId = fileId;
          if (ytLink) grouped[cleanCode].englishYtLink = ytLink;
        } else {
          if (!grouped[cleanCode].mediums.includes('Hindi Medium')) {
            grouped[cleanCode].mediums.push('Hindi Medium');
          }
          grouped[cleanCode].hindiFileId = fileId;
          if (ytLink) grouped[cleanCode].hindiYtLink = ytLink;
        }

        if (ytLink && !grouped[cleanCode].ytLink) {
          grouped[cleanCode].ytLink = ytLink;
        }
      }

      const snap = await db.collection('pdf_store').get();
      const existingByCode = {};
      snap.forEach(doc => {
        const d = doc.data();
        const code = String(d.subjectCode || '').trim().toUpperCase();
        if (!code) return;
        if (!existingByCode[code]) existingByCode[code] = [];
        existingByCode[code].push({ id: doc.id, ...d });
      });

      let batch = db.batch();
      let opCount = 0;
      let mergedSubjects = 0;
      let deletedDuplicates = 0;

      for (const code of Object.keys(grouped)) {
        const g = grouped[code];
        const existingList = existingByCode[code] || [];
        const letters = code.replace(/[^A-Z]/g, '') || 'IGNOU';

        let primaryDoc = existingList.find(d => !d.id.endsWith('_Hindi') && !d.id.endsWith('_English')) || existingList[0];
        const targetDocId = primaryDoc ? primaryDoc.id : code.replace(/[^A-Za-z0-9_-]/g, '');
        const docRef = db.collection('pdf_store').doc(targetDocId);

        const payload = {
          subjectCode: code,
          subjectName: (primaryDoc && primaryDoc.subjectName && !primaryDoc.subjectName.includes('Solved Assignment ('))
            ? primaryDoc.subjectName
            : `${code} Solved Assignment`,
          courseName: (primaryDoc && primaryDoc.courseName) ? primaryDoc.courseName : letters,
          courses: (primaryDoc && Array.isArray(primaryDoc.courses) && primaryDoc.courses.length) ? primaryDoc.courses : [letters],
          price: (primaryDoc && primaryDoc.price) ? Number(primaryDoc.price) : 25,
          mediums: g.mediums,
          medium: g.mediums[0] || 'Hindi Medium',
          sessions: ['June', 'December'],
          session: 'June',
          typedPDF: true,
          hindiFileId: g.hindiFileId || (primaryDoc && primaryDoc.hindiFileId) || '',
          englishFileId: g.englishFileId || (primaryDoc && primaryDoc.englishFileId) || '',
          fileId: g.hindiFileId || g.englishFileId || '',
          driveId: g.hindiFileId || g.englishFileId || '',
          ytLink: g.ytLink || (primaryDoc && primaryDoc.ytLink) || '',
          hindiYtLink: g.hindiYtLink || '',
          englishYtLink: g.englishYtLink || '',
          whatsapp: admin.firestore.FieldValue.delete()
        };

        batch.set(docRef, payload, { merge: true });
        opCount++;
        mergedSubjects++;

        for (const oldDoc of existingList) {
          if (oldDoc.id !== targetDocId) {
            batch.delete(db.collection('pdf_store').doc(oldDoc.id));
            opCount++;
            deletedDuplicates++;
          }
        }

        if (opCount >= 400) {
          await batch.commit();
          batch = db.batch();
          opCount = 0;
        }
      }

      if (opCount > 0) await batch.commit();

      return res.status(200).json({
        success: true,
        mergedSubjects,
        deletedDuplicates,
        message: `Synced ${mergedSubjects} unique subjects & removed ${deletedDuplicates} duplicate cards!`
      });
    }

    // 0.1 COMPLETE PROFILE (Saves Name, Mobile, Shop Owner status)
    if (action === 'complete-profile' && req.method === 'POST') {
      const { uid, email, name, mobile, isShopOwner, fingerprint, refCode } = req.body;
      const userRef = db.collection('users').doc(uid);
      const generatedRefCode = 'SHGC' + uid.substring(0, 5).toUpperCase();

      await userRef.set({
        email: email || '',
        name: name || '',
        mobile: mobile || '',
        isShopOwner: Boolean(isShopOwner),
        walletBalance: 0,
        myRefCode: generatedRefCode,
        referredBy: refCode || null,
        totalPdfsBought: 0,
        referralRewardClaimed: false,
        devices: [fingerprint || 'default'],
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });

      return res.status(200).json({ success: true });
    }

    // 0.2 BULK SAVE PROMO CODES (For Admin Bulk Upload)
    if (action === 'bulk-save-promos' && req.method === 'POST') {
      const { codes, discount, minAmount } = req.body;
      if (!Array.isArray(codes) || !codes.length) return res.status(400).json({ error: 'Invalid codes list' });

      let batch = db.batch();
      for (let c of codes) {
        const cleanCode = String(c).trim().toUpperCase();
        if (!cleanCode) continue;
        const ref = db.collection('promo_codes').doc(cleanCode);
        batch.set(ref, {
          code: cleanCode,
          discount: Number(discount || 10),
          minAmount: Number(minAmount || 25),
          active: true,
          createdAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      }
      await batch.commit();
      return res.status(200).json({ success: true, message: `Successfully added ${codes.length} promo codes!` });
    }

    // 0.3 SEND PROMO CODE TO TELEGRAM
    if (action === 'send-telegram-promo' && req.method === 'POST') {
      const { code, discount, minAmount } = req.body;
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      const chatId = process.env.TELEGRAM_CHAT_ID;

      if (!botToken || !chatId) {
        return res.status(400).json({ error: 'Telegram Bot Token or Chat ID missing in Vercel environment variables!' });
      }

      const message = `🔥 *TODAY'S SPECIAL PROMO CODE!* 🔥\n\n` +
                      `🎁 Code: \`${code}\`\n` +
                      `💰 Discount: *₹${discount} OFF*\n` +
                      `🛒 Min Order: *₹${minAmount || 25}*\n\n` +
                      `👉 Visit portal & apply now: https://www.studenthelpclub.in\n` +
                      `⚡ *Student Help Club Instant Portal*`;

      const telegramUrl = `https://api.telegram.org/bot${botToken}/sendMessage`;
      const tgRes = await fetch(telegramUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: 'Markdown'
        })
      });

      const tgData = await tgRes.json();
      if (!tgData.ok) {
        return res.status(500).json({ error: 'Telegram API Error: ' + (tgData.description || 'Failed to send') });
      }

      return res.status(200).json({ success: true, message: 'Promo code successfully broadcasted to Telegram!' });
    }

    // 1. DEVICE FOOTPRINT CHECK & AUTO-CREATE USER ON LOGIN
    if (action === 'verify-device' && req.method === 'POST') {
      const { uid, fingerprint } = req.body;
      if (!uid || !fingerprint) return res.status(400).json({ error: 'Invalid data' });

      const userRef = db.collection('users').doc(uid);
      const userDoc = await userRef.get();

      if (!userDoc.exists) {
        return res.status(200).json({ isNewUser: true, hasProfile: false });
      }

      const userData = userDoc.data();
      if (!userData.name || !userData.mobile) {
        return res.status(200).json({ isNewUser: false, hasProfile: false });
      }

      let devices = userData.devices || [];
      if (!devices.includes(fingerprint)) {
        if (devices.length >= 2) {
          return res.status(403).json({ error: 'Account Sharing Blocked! Max 2 devices allowed.' });
        }
        devices.push(fingerprint);
        await userRef.update({ devices });
      }

      return res.status(200).json({
        status: 'OK',
        hasProfile: true,
        walletBalance: userData.walletBalance || 0,
        myRefCode: userData.myRefCode
      });
    }

    // 2. VALIDATE DAILY DYNAMIC PROMO CODE
    if (action === 'verify-promo' && req.method === 'POST') {
      const { code, cartTotal } = req.body;
      if (!code) return res.status(400).json({ error: 'Enter promo code' });

      const promoDoc = await db.collection('promo_codes').doc(code.toUpperCase()).get();
      if (!promoDoc.exists || !promoDoc.data().active) {
        return res.status(400).json({ error: 'Invalid ya Expired Promo Code!' });
      }
      const promo = promoDoc.data();
      if (cartTotal < (promo.minAmount || 0)) {
        return res.status(400).json({ error: `Ye code minimum ₹${promo.minAmount} ke order par lagta hai.` });
      }
      return res.status(200).json({ discount: Number(promo.discount), code: code.toUpperCase() });
    }

    // 3. CHECKOUT USING WALLET (Saves exact selected Medium & Session)
    if (action === 'wallet-checkout' && req.method === 'POST') {
      const { uid, itemIds, items, promoCode } = req.body;
      const cartList = Array.isArray(items) && items.length
        ? items
        : (Array.isArray(itemIds) ? itemIds.map(id => ({ id })) : []);

      if (!uid || !cartList.length) return res.status(400).json({ error: 'Cart is empty' });

      const userRef = db.collection('users').doc(uid);
      // Only the reads are on a deadline. Everything below the balance check writes money, and
      // a write phase must never be cut off halfway, so it runs unbounded as before.
      let readPhase;
      try {
        readPhase = await Promise.race([(async () => {
          const userDoc = await userRef.get();
          if (!userDoc.exists) return { missingUser: true };
          const u = userDoc.data();
          let sum = 0;
          const items = [];
          for (const cItem of cartList) {
            const pdfDoc = await db.collection('pdf_store').doc(cItem.id).get();
            if (pdfDoc.exists) {
              const d = pdfDoc.data();
              sum += Number(d.price || 25);
              items.push({
                docId: cItem.id,
                subjectCode: d.subjectCode || 'IGNOU',
                subjectName: d.subjectName || 'Assignment PDF',
                medium: cItem.medium || d.medium || 'Hindi Medium',
                session: cItem.session || 'June'
              });
            }
          }
          if (promoCode) {
            const pDoc = await db.collection('promo_codes').doc(promoCode.toUpperCase()).get();
            if (pDoc.exists && pDoc.data().active && sum >= (pDoc.data().minAmount || 0)) {
              sum = Math.max(0, sum - Number(pDoc.data().discount));
            }
          }
          READS_WARM = true;
          return { user: u, total: sum, purchasedItems: items };
        })(), deadlineAfter(readDeadlineMs())]);
      } catch (e) {
        if (e && e.deadline) {
          return res.status(503).json({ error: 'Checkout is taking too long right now. Your bag is saved, please try again in a moment or message us on WhatsApp.' });
        }
        throw e;
      }
      if (readPhase.missingUser) return res.status(404).json({ error: 'User not found' });
      const user = readPhase.user;
      let total = readPhase.total;
      const purchasedItems = readPhase.purchasedItems;

      if (Number(user.walletBalance || 0) < total) {
        return res.status(400).json({ error: 'Wallet mein balance kam hai! Pehle Add Money karein.' });
      }

      const newCount = (user.totalPdfsBought || 0) + purchasedItems.length;
      const expiresAt = new Date();
      expiresAt.setMonth(expiresAt.getMonth() + 6);

      await userRef.update({
        walletBalance: admin.firestore.FieldValue.increment(-total),
        totalPdfsBought: newCount
      });

      await db.collection('wallet_history').add({
        uid,
        type: 'DEBIT',
        amount: total,
        reason: `Purchased ${purchasedItems.length} PDF(s)`,
        timestamp: admin.firestore.FieldValue.serverTimestamp()
      });

      for (const item of purchasedItems) {
        await db.collection('orders').add({
          uid,
          docId: item.docId,
          subjectCode: item.subjectCode,
          subjectName: item.subjectName,
          medium: item.medium,
          session: item.session,
          expiresAt: expiresAt.toISOString(),
          timestamp: admin.firestore.FieldValue.serverTimestamp()
        });
      }

      if (user.referredBy && !user.referralRewardClaimed && newCount >= 8) {
        const refQuery = await db.collection('users').where('myRefCode', '==', user.referredBy).limit(1).get();
        if (!refQuery.empty) {
          const referrerDoc = refQuery.docs[0];
          await referrerDoc.ref.update({ walletBalance: admin.firestore.FieldValue.increment(10) });
          await db.collection('wallet_history').add({
            uid: referrerDoc.id,
            type: 'CREDIT',
            amount: 10,
            reason: `Referral Bonus: User completed 8 PDF purchases!`,
            timestamp: admin.firestore.FieldValue.serverTimestamp()
          });
          await userRef.update({ referralRewardClaimed: true });
        }
      }

      return res.status(200).json({ success: true });
    }

    // 4. SECURE GOOGLE DRIVE DOWNLOAD PROXY (Picks Hindi or English File ID based on Order)
    if (action === 'download-pdf' && req.method === 'POST') {
      const { uid, docId, medium, claimToken } = req.body;
      if (!uid && !claimToken) return res.status(400).json({ error: 'UID missing' });

      // Two ways in: an account, or the claim token handed to a buyer who paid without one.
      // The token only ever reaches the order documents for the bag that was actually paid for.
      let order = null;
      if (claimToken) {
        const claimSnap = await db.collection('orders')
          .where('claimToken', '==', String(claimToken))
          .get();
        const match = claimSnap.docs.map(d => d.data()).find(o => String(o.docId) === String(docId));
        if (match) order = match;
      }
      if (!order) {
        if (!uid) return res.status(403).json({ error: 'Order not found!' });
        const userDoc = await db.collection('users').doc(uid).get();
        if (!userDoc.exists) return res.status(403).json({ error: 'User not found' });

        const orderSnap = await db.collection('orders')
          .where('uid', '==', uid)
          .where('docId', '==', docId)
          .get();

        if (orderSnap.empty) return res.status(403).json({ error: 'Order not found!' });
        order = orderSnap.docs[0].data();
      }
      if (new Date(order.expiresAt) < new Date()) {
        return res.status(403).json({ error: '6 Months Download Validity Expired!' });
      }

      const wantedMedium = String(medium || order.medium || 'Hindi').toLowerCase();
      let fileId = "";

      const storeDoc = await db.collection('pdf_store').doc(docId).get();
      if (storeDoc.exists) {
        const d = storeDoc.data();
        if (wantedMedium.includes('eng')) fileId = d.englishFileId || d.fileId || d.driveId;
        else fileId = d.hindiFileId || d.fileId || d.driveId;
      }

      if (!fileId) return res.status(404).json({ error: 'Drive File ID not found!' });

      const directDownloadUrl = `https://drive.google.com/uc?export=download&id=${fileId}`;
      return res.status(200).json({ downloadUrl: directDownloadUrl });
    }

    // 5. DASHBOARD DATA
    if (action === 'dashboard-data' && req.method === 'POST') {
      const { uid, fingerprint } = req.body;
      if (!uid) return res.status(400).json({ error: 'UID missing' });

      const userRef = db.collection('users').doc(uid);
      let userDoc = await userRef.get();
      const generatedRefCode = 'SHGC' + uid.substring(0, 5).toUpperCase();

      if (!userDoc.exists) {
        await userRef.set({
          walletBalance: 0,
          myRefCode: generatedRefCode,
          referredBy: null,
          totalPdfsBought: 0,
          referralRewardClaimed: false,
          devices: [fingerprint || 'default'],
          createdAt: admin.firestore.FieldValue.serverTimestamp()
        });
        userDoc = await userRef.get();
      }

      const userData = userDoc.data();
      let myRefCode = userData.myRefCode || generatedRefCode;
      if (!userData.myRefCode) await userRef.update({ myRefCode });

      const ordersSnap = await db.collection('orders').where('uid', '==', uid).get();
      const orders = [];

      for (const doc of ordersSnap.docs) {
        const ord = doc.data();
        let ytLink = "";
        let subName = ord.subjectName || "";
        const pdfStoreDoc = await db.collection('pdf_store').doc(ord.docId).get();
        if (pdfStoreDoc.exists) {
          const d = pdfStoreDoc.data();
          ytLink = (String(ord.medium || '').toLowerCase().includes('eng') ? d.englishYtLink : d.hindiYtLink) || d.ytLink || "";
          subName = subName || d.subjectName || "Solved Assignment PDF";
        }
        orders.push({
          docId: ord.docId,
          subjectCode: ord.subjectCode || 'IGNOU',
          subjectName: subName,
          medium: ord.medium || 'Hindi Medium',
          session: ord.session || 'June',
          expiresAt: ord.expiresAt || new Date().toISOString(),
          ytLink: ytLink
        });
      }

      return res.status(200).json({
        walletBalance: userData.walletBalance || 0,
        myRefCode: myRefCode,
        orders: orders
      });
    }

    // 6. CREATE RAZORPAY CART ORDER
    if (action === 'create-cart-order' && req.method === 'POST') {
      const { itemIds, promoCode, items, uid } = req.body;
      // The Firestore SDK retries RESOURCE_EXHAUSTED with backoff, so a quota blip used to hold
      // the buyer for 9 to 13 seconds before the page gave up. The reads now run against a hard
      // deadline: if they are not back in time the request fails at once and the page shows its
      // WhatsApp card. A healthy checkout never reaches the deadline, so its timing is unchanged.
      let total;
      try {
        total = await Promise.race([(async () => {
          let sum = 0;
          for (const id of itemIds) {
            const pdfDoc = await db.collection('pdf_store').doc(id).get();
            if (pdfDoc.exists) sum += Number(pdfDoc.data().price || 25);
          }
          if (promoCode) {
            const pDoc = await db.collection('promo_codes').doc(promoCode.toUpperCase()).get();
            if (pDoc.exists && pDoc.data().active && sum >= (pDoc.data().minAmount || 0)) {
              sum = Math.max(0, sum - Number(pDoc.data().discount));
            }
          }
          READS_WARM = true;
          return sum;
        })(), deadlineAfter(readDeadlineMs())]);
      } catch (e) {
        if (e && e.deadline) {
          return res.status(503).json({ error: 'Checkout is taking too long right now. Your bag is saved, please try again in a moment or message us on WhatsApp.' });
        }
        throw e;
      }

      // The Razorpay call keeps no short deadline of its own: it is a third party and can
      // legitimately take a couple of seconds. The page's own slow-checkout timer still covers it.
      const order = await razorpay.orders.create({
        amount: total * 100,
        currency: 'INR',
        receipt: `shgc_cart_${Date.now()}`
      });

      // Record what this Razorpay order is for. If the buyer's browser never comes back after
      // paying (closed tab, blocked storage, quota, a failed client write) the webhook can
      // still turn the payment into an order from this record. Best effort: a failure here
      // must never stop a sale, so it is caught and the checkout carries on.
      let intentRecorded = false;
      try {
        const cartItems = Array.isArray(items) && items.length
          ? items.map(c => ({
              id: String((c && c.id) || ''),
              medium: String((c && c.medium) || ''),
              session: String((c && c.session) || ''),
              mode: String((c && c.mode) || ''),
              price: Number((c && c.price) || 0)
            })).filter(c => c.id)
          : (Array.isArray(itemIds) ? itemIds.map(id => ({ id: String(id), medium: '', session: '', mode: '', price: 0 })) : []);
        await db.collection('pending_orders').doc(order.id).set({
          razorpayOrderId: order.id,
          uid: uid || null,
          amount: order.amount,
          items: cartItems,
          promoCode: promoCode ? String(promoCode).toUpperCase() : null,
          status: 'created',
          createdAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        intentRecorded = true;
      } catch (e) {
        console.warn('pending order not recorded: ' + (e && e.message));
      }

      return res.status(200).json({ order_id: order.id, amount: order.amount, key: process.env.RAZORPAY_KEY_ID, intent_recorded: intentRecorded });
    }

    // 6b. VERIFY CART AMOUNT (no Razorpay call)
    // The page pre-creates an order while the bag sits open, and calls this at pay time to make
    // sure the amount it is about to open is still the server's own total for this exact bag.
    // Same reads, same promo rule, same deadline as create-cart-order; it just does not create
    // anything, so it is cheap and it can never leave an order behind.
    if (action === 'verify-cart-amount' && req.method === 'POST') {
      const { itemIds, promoCode } = req.body;
      if (!Array.isArray(itemIds) || !itemIds.length) return res.status(400).json({ error: 'Cart is empty' });
      let total;
      try {
        total = await Promise.race([(async () => {
          let sum = 0;
          for (const id of itemIds) {
            const pdfDoc = await db.collection('pdf_store').doc(id).get();
            if (pdfDoc.exists) sum += Number(pdfDoc.data().price || 25);
          }
          if (promoCode) {
            const pDoc = await db.collection('promo_codes').doc(promoCode.toUpperCase()).get();
            if (pDoc.exists && pDoc.data().active && sum >= (pDoc.data().minAmount || 0)) {
              sum = Math.max(0, sum - Number(pDoc.data().discount));
            }
          }
          READS_WARM = true;
          return sum;
        })(), deadlineAfter(readDeadlineMs())]);
      } catch (e) {
        if (e && e.deadline) {
          return res.status(503).json({ error: 'Checkout is taking too long right now. Your bag is saved, please try again in a moment or message us on WhatsApp.' });
        }
        throw e;
      }
      return res.status(200).json({ amount: total * 100, total });
    }

    // 7. VERIFY RAZORPAY CART PAYMENT
    // Money has already left the buyer's account by the time this runs, so it never depends on
    // an account existing. A buyer with no uid gets the order written with a claim token and the
    // download links back in this response; signing in later only attaches those orders to the
    // account. Nothing here is gated behind a profile form.
    if (action === 'verify-cart-payment' && req.method === 'POST') {
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature, uid, itemIds, items } = req.body;

      const body = razorpay_order_id + "|" + razorpay_payment_id;
      const expectedSignature = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(body).digest('hex');

      if (expectedSignature !== razorpay_signature) {
        return res.status(400).json({ error: 'Payment Signature Mismatch!' });
      }

      // What was bought. The page's own bag wins for medium and session, because that is the
      // choice the buyer made last and the medium decides which file they receive. When the page
      // sends no bag (a recovery call), the intent recorded at order creation is used instead.
      let intent = null;
      try {
        const intentSnap = await db.collection('pending_orders').doc(String(razorpay_order_id)).get();
        if (intentSnap.exists) intent = intentSnap.data();
      } catch (e) {}

      const cartList = (Array.isArray(items) && items.length)
        ? items
        : ((intent && Array.isArray(intent.items) && intent.items.length)
            ? intent.items
            : (Array.isArray(itemIds) ? itemIds.map(id => ({ id })) : []));

      const guest = !uid;
      const claimToken = guest ? crypto.randomBytes(24).toString('hex') : null;

      const expiresAt = new Date();
      expiresAt.setMonth(expiresAt.getMonth() + 6);

      const downloads = [];

      for (const cItem of cartList) {
        const pdfDoc = await db.collection('pdf_store').doc(String(cItem.id)).get();
        if (!pdfDoc.exists) continue;
        const d = pdfDoc.data();
        const medium = cItem.medium || d.medium || 'Hindi Medium';
        const session = cItem.session || 'June';

        const orderDoc = {
          docId: String(cItem.id),
          subjectCode: d.subjectCode,
          subjectName: d.subjectName || 'Assignment PDF',
          medium,
          session,
          amount: Number(d.price || 25),
          expiresAt: expiresAt.toISOString(),
          timestamp: admin.firestore.FieldValue.serverTimestamp(),
          razorpayOrderId: razorpay_order_id,
          razorpayPaymentId: razorpay_payment_id
        };
        if (guest) {
          orderDoc.uid = null;
          orderDoc.claimToken = claimToken;
          orderDoc.claimed = false;
        } else {
          orderDoc.uid = uid;
        }
        await db.collection('orders').add(orderDoc);

        const wantedMedium = String(medium || 'Hindi').toLowerCase();
        const fileId = wantedMedium.includes('eng')
          ? (d.englishFileId || d.fileId || d.driveId)
          : (d.hindiFileId || d.fileId || d.driveId);
        downloads.push({
          docId: String(cItem.id),
          subjectCode: d.subjectCode || String(cItem.id),
          subjectName: d.subjectName || 'Assignment PDF',
          medium,
          session,
          downloadUrl: fileId ? `https://drive.google.com/uc?export=download&id=${fileId}` : null
        });
      }

      if (!guest) {
        const userRef = db.collection('users').doc(uid);
        const userDoc = await userRef.get();
        const user = userDoc.exists ? userDoc.data() : null;
        if (user) {
          await userRef.update({ totalPdfsBought: (user.totalPdfsBought || 0) + cartList.length });
        }
      }

      // Mark the pending record paid so the webhook cannot record this payment twice.
      try {
        await db.collection('pending_orders').doc(String(razorpay_order_id)).set({
          status: 'paid',
          paidBy: 'client',
          uid: uid || null,
          claimToken: claimToken || null,
          razorpayPaymentId: razorpay_payment_id,
          paidAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      } catch (e) {}

      return res.status(200).json({ success: true, claim_token: claimToken, downloads });
    }

    // 7a. CLAIM A GUEST ORDER AFTER SIGN-IN
    // The buyer already has the file. This only moves the orders they paid for onto their
    // account so they can download again later. Safe to call twice.
    if (action === 'claim-guest-order' && req.method === 'POST') {
      const { claimToken, uid } = req.body;
      if (!claimToken || !uid) return res.status(400).json({ error: 'Invalid details' });

      const claimSnap = await db.collection('orders')
        .where('claimToken', '==', String(claimToken))
        .get();
      if (claimSnap.empty) return res.status(404).json({ error: 'Nothing to claim' });

      let claimed = 0, already = 0;
      for (const docSnap of claimSnap.docs) {
        const o = docSnap.data();
        if (o.uid === uid) { already++; continue; }
        if (o.uid && o.uid !== uid) { already++; continue; }
        await docSnap.ref.set({
          uid,
          claimed: true,
          claimedAt: admin.firestore.FieldValue.serverTimestamp(),
          claimToken: null
        }, { merge: true });
        claimed++;
      }
      return res.status(200).json({ success: true, claimed, already });
    }

    // 7b. RAZORPAY WEBHOOK
    // The buyer's browser is not a reliable witness. A closed tab, blocked storage, a quota blip
    // or a failed client write used to leave a captured payment with no order behind it. Razorpay
    // signs every webhook with the secret from its dashboard, so this endpoint can trust the
    // payment itself and turn the record create-cart-order already wrote into the order.
    // Fails closed: with no secret set, nothing is accepted.
    if (action === 'razorpay-webhook' && req.method === 'POST') {
      const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
      if (!secret) {
        console.error('razorpay-webhook: RAZORPAY_WEBHOOK_SECRET is not set, refusing every event');
        return res.status(503).json({ error: 'Webhook not configured' });
      }

      const signature = req.headers['x-razorpay-signature'];
      if (!signature) return res.status(400).json({ error: 'Missing signature' });

      const rawBody = typeof req.body === 'string'
        ? req.body
        : (Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body || {}));
      const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
      const givenBuf = Buffer.from(String(signature), 'utf8');
      const expectedBuf = Buffer.from(expected, 'utf8');
      if (givenBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(givenBuf, expectedBuf)) {
        return res.status(400).json({ error: 'Invalid webhook signature' });
      }

      const event = req.body || {};
      const eventType = String(event.event || '');
      const eventId = String(req.headers['x-razorpay-event-id'] || event.id || '');

      // Razorpay retries a webhook it thinks failed, and the page's own verify-cart-payment may
      // have recorded the same payment already. Both must end here once, not twice.
      if (eventId) {
        const seenRef = db.collection('webhook_events').doc(eventId);
        const seen = await seenRef.get();
        if (seen.exists) return res.status(200).json({ ok: true, duplicate: true });
      }

      const payment = (event.payload && event.payload.payment && event.payload.payment.entity) || null;
      if (!payment || !payment.order_id) {
        if (eventId) await db.collection('webhook_events').doc(eventId).set({
          type: eventType, handled: 'no payment entity',
          receivedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        return res.status(200).json({ ok: true, ignored: 'no payment entity' });
      }

      const orderId = String(payment.order_id);
      const pendingRef = db.collection('pending_orders').doc(orderId);
      const pendingSnap = await pendingRef.get();
      const pending = pendingSnap.exists ? pendingSnap.data() : null;

      if (eventType === 'payment.failed') {
        await pendingRef.set({
          status: 'failed',
          failureReason: payment.error_description || payment.error_code || null,
          razorpayPaymentId: payment.id || null,
          failedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        if (eventId) await db.collection('webhook_events').doc(eventId).set({
          type: eventType, orderId, handled: 'marked failed',
          receivedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        return res.status(200).json({ ok: true });
      }

      if (eventType !== 'payment.captured') {
        if (eventId) await db.collection('webhook_events').doc(eventId).set({
          type: eventType, orderId, handled: 'ignored event type',
          receivedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        return res.status(200).json({ ok: true, ignored: eventType });
      }

      if (!pending) {
        // A payment whose intent was never recorded. Keep it findable rather than inventing an
        // order: the amount is real money and someone has to reconcile it by hand.
        await pendingRef.set({
          razorpayOrderId: orderId,
          status: 'paid_unknown_intent',
          razorpayPaymentId: payment.id || null,
          amount: payment.amount || null,
          email: payment.email || null,
          contact: payment.contact || null,
          createdAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        console.error('razorpay-webhook: payment ' + payment.id + ' for order ' + orderId + ' has no recorded intent');
        if (eventId) await db.collection('webhook_events').doc(eventId).set({
          type: eventType, orderId, handled: 'no intent',
          receivedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        return res.status(200).json({ ok: true, unmatched: true });
      }

      if (pending.status === 'paid' || pending.status === 'paid_unclaimed') {
        if (eventId) await db.collection('webhook_events').doc(eventId).set({
          type: eventType, orderId, handled: 'already recorded',
          receivedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        return res.status(200).json({ ok: true, duplicate: true });
      }

      if (Number(pending.amount) !== Number(payment.amount)) {
        await pendingRef.set({
          status: 'amount_mismatch',
          razorpayPaymentId: payment.id || null,
          paidAmount: payment.amount || null,
          checkedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        console.error('razorpay-webhook: amount mismatch on ' + orderId + ' expected ' + pending.amount + ' paid ' + payment.amount);
        return res.status(200).json({ ok: true, mismatch: true });
      }

      const intentItems = Array.isArray(pending.items) ? pending.items : [];
      const uid = pending.uid || null;

      if (!uid) {
        // A guest paid before signing in. The payment is safe here and the page claims it on
        // sign-in; the order itself still waits for an account.
        await pendingRef.set({
          status: 'paid_unclaimed',
          razorpayPaymentId: payment.id || null,
          email: payment.email || null,
          contact: payment.contact || null,
          paidAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        if (eventId) await db.collection('webhook_events').doc(eventId).set({
          type: eventType, orderId, handled: 'paid, no uid yet',
          receivedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        return res.status(200).json({ ok: true, unclaimed: true });
      }

      const userRef = db.collection('users').doc(uid);
      const userDoc = await userRef.get();
      const user = userDoc.exists ? userDoc.data() : null;

      const expiresAt = new Date();
      expiresAt.setMonth(expiresAt.getMonth() + 6);

      for (const cItem of intentItems) {
        const pdfDoc = await db.collection('pdf_store').doc(String(cItem.id)).get();
        if (!pdfDoc.exists) continue;
        const d = pdfDoc.data();
        await db.collection('orders').add({
          uid,
          docId: String(cItem.id),
          subjectCode: d.subjectCode,
          subjectName: d.subjectName || 'Assignment PDF',
          medium: cItem.medium || d.medium || 'Hindi Medium',
          session: cItem.session || 'June',
          expiresAt: expiresAt.toISOString(),
          timestamp: admin.firestore.FieldValue.serverTimestamp(),
          razorpayOrderId: orderId,
          razorpayPaymentId: payment.id || null,
          recordedBy: 'webhook'
        });
      }

      if (user) {
        await userRef.update({
          totalPdfsBought: (user.totalPdfsBought || 0) + intentItems.length
        });
      }

      await pendingRef.set({
        status: 'paid',
        paidBy: 'webhook',
        razorpayPaymentId: payment.id || null,
        paidAt: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });

      if (eventId) await db.collection('webhook_events').doc(eventId).set({
        type: eventType, orderId, handled: 'order recorded', items: intentItems.length,
        receivedAt: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });

      return res.status(200).json({ ok: true, recorded: intentItems.length });
    }

    // 8. CREATE WALLET RECHARGE ORDER
    if (action === 'create-wallet-order' && req.method === 'POST') {
      const { amount } = req.body;
      if (!amount || Number(amount) < 10) return res.status(400).json({ error: 'Minimum amount is ₹10' });

      const order = await razorpay.orders.create({
        amount: Number(amount) * 100,
        currency: 'INR',
        receipt: `wallet_${Date.now()}`
      });
      return res.status(200).json({ order_id: order.id, amount: order.amount, key: process.env.RAZORPAY_KEY_ID });
    }

    // 9. VERIFY WALLET RECHARGE
    if (action === 'verify-wallet-recharge' && req.method === 'POST') {
      const { razorpay_payment_id, uid, amount } = req.body;
      if (!uid || !amount) return res.status(400).json({ error: 'Invalid details' });

      const userRef = db.collection('users').doc(uid);
      await userRef.update({
        walletBalance: admin.firestore.FieldValue.increment(Number(amount))
      });

      await db.collection('wallet_history').add({
        uid,
        type: 'CREDIT',
        amount: Number(amount),
        reason: `Wallet Recharge via Razorpay (${razorpay_payment_id})`,
        timestamp: admin.firestore.FieldValue.serverTimestamp()
      });

      return res.status(200).json({ success: true });
    }

    return res.status(400).json({ error: 'Invalid Action' });
  } catch (err) {
    console.error('Backend Error:', err);
    return res.status(500).json({ error: err.message });
  }
};
