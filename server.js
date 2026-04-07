import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(cors());
app.use(express.json());

/* --- IN MEMORY DATABASE (Prendé App) --- */
const db = {
    clubs: [],  // { id, name, email, password, code, products: [], posts: [], members: [] }
    users: [],  // { id, name, email, password, joinedClubs: [] } // joinedClubs holds club ids
    globalChat: []
};

// Utils
const generateUniqueCode = () => 'PRENDE-' + Math.random().toString(36).substring(2, 6).toUpperCase();

/* ==================================
             AUTH LOGIC 
================================== */

// Register Club
app.post('/api/register/club', (req, res) => {
    const { name, email, password } = req.body;
    if (db.clubs.find(c => c.email === email)) return res.status(400).json({ error: 'Email ya registrado.' });

    const newClub = {
        id: 'club_' + Date.now(),
        code: generateUniqueCode(),
        name, email, password,
        products: [], posts: [], members: [], balance: 0
    };
    db.clubs.push(newClub);
    res.json({ success: true, role: 'club', data: newClub });
});

// Register User
app.post('/api/register/user', (req, res) => {
    const { name, email, password } = req.body;
    if (db.users.find(u => u.email === email)) return res.status(400).json({ error: 'Email ya registrado.' });

    const newUser = {
        id: 'user_' + Date.now(),
        name, email, password,
        joinedClubs: []
    };
    db.users.push(newUser);
    res.json({ success: true, role: 'user', data: newUser });
});

// Login Generic (Checks both arrays)
app.post('/api/login', (req, res) => {
    const { email, password } = req.body;
    const club = db.clubs.find(c => c.email === email && c.password === password);
    if (club) return res.json({ role: 'club', data: club });

    const user = db.users.find(u => u.email === email && u.password === password);
    if (user) return res.json({ role: 'user', data: user });

    res.status(401).json({ error: 'Credenciales incorrectas' });
});

/* ==================================
          CLUB PORTAL (ADMIN)
================================== */
app.get('/api/club/:clubId/dashboard', (req, res) => {
    const club = db.clubs.find(c => c.id === req.params.clubId);
    if (!club) return res.status(404).json({ error: 'Club Not Found' });

    // Resolve members info
    const resolvedMembers = club.members.map(mId => db.users.find(u => u.id === mId)).filter(u => u);
    res.json({
        ...club,
        membersList: resolvedMembers
    });
});

app.post('/api/club/:clubId/product', (req, res) => {
    const club = db.clubs.find(c => c.id === req.params.clubId);
    const product = { id: 'prod_' + Date.now(), name: req.body.name, price: req.body.price, stock: req.body.stock };
    club.products.push(product);
    res.json(club.products);
});

app.post('/api/club/:clubId/post', (req, res) => {
    const club = db.clubs.find(c => c.id === req.params.clubId);
    const post = { id: 'post_' + Date.now(), content: req.body.content, time: new Date().toLocaleTimeString() };
    club.posts.push(post);
    res.json(club.posts);
});

/* ==================================
          USER PORTAL (SOCIAL)
================================== */
app.get('/api/user/:userId/dashboard', (req, res) => {
    const user = db.users.find(u => u.id === req.params.userId);
    if (!user) return res.status(404).json({ error: 'User Not Found' });

    // Resolve clubs they joined
    const populatedClubs = user.joinedClubs.map(cId => {
        const c = db.clubs.find(cl => cl.id === cId);
        return {
            id: c.id, name: c.name, products: c.products, posts: c.posts
        };
    });

    res.json({
        ...user,
        myClubs: populatedClubs
    });
});

// User enters a code to join a club community
app.post('/api/user/:userId/join', (req, res) => {
    const { clubCode } = req.body;
    const user = db.users.find(u => u.id === req.params.userId);
    const club = db.clubs.find(c => c.code === clubCode);

    if (!club) return res.status(404).json({ error: 'Código de Club inválido o no existe.' });
    if (user.joinedClubs.includes(club.id)) return res.status(400).json({ error: 'Ya eres miembro de esta comunidad.' });

    user.joinedClubs.push(club.id);
    club.members.push(user.id);

    res.json({ success: true, clubName: club.name, joinedClubs: user.joinedClubs });
});

/* ==================================
               SOCKETS
================================== */
io.on('connection', (socket) => {
    console.log('Socket connected:', socket.id);

    socket.on('join_room', (roomId) => {
        socket.join(roomId);
        // roomId is either "global" or a specific club.id (e.g., "club_12345")
    });

    socket.on('send_message', (data) => {
        // data.room dictates the destination
        io.to(data.room).emit('receive_message', data);

        if (data.room === 'global') {
            db.globalChat.push(data);
        }
        // Could also push to a club's specific chat history if added to DB
    });

    socket.on('disconnect', () => console.log('Socket disconnected:', socket.id));
});

const PORT = 3001;
server.listen(PORT, () => {
    console.log(`Prendé App Backend Server running on http://localhost:${PORT}`);
});
