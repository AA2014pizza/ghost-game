// --- 1. SERVER DEPENDENCY MODULES ---
// Load Express to host static browser files and Socket.io for continuous network pipes
const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http, {
    cors: { origin: "*" } // Allows browser testing from anywhere safely
});

// --- 2. HOST STATIC FRONT-END ASSETS ---
// Tells the server to automatically load your index.html and game.js to players
app.use(express.static(__dirname));

// --- 3. MASTER GAME STATE MANAGEMENT ---
// Keeps a live, centralized record of every connected ghost on the network
let players = {};

// Listen for network socket handshake connections from client browsers
io.on('connection', (socket) => {
    console.log(`User connected: ${socket.id}`);

    // Determine initial spawn coordinates dynamically based on lobby headcount
    // Player 1 drops on the left (x: 100), Player 2 drops on the right (x: 600)
    const totalCurrentPlayers = Object.keys(players).length;
    const initialX = totalCurrentPlayers === 0 ? 100 : 600;
    const initialDir = totalCurrentPlayers === 0 ? 1 : -1;

    // Create a server master copy profile for this specific connection slot
    players[socket.id] = {
        id: socket.id,
        x: initialX,
        y: 272, // Snapped directly down to the canvas floor line level
        facingDirection: initialDir,
        isMoving: false,
        isJumping: false,
        isAttacking: false,
        isCastingSpell: false,
        currentFrame: 0
    };

    // Step A: Send the active player list exclusively to the newcomer
    socket.emit('currentPlayers', players);

    // Step B: Alert all preexisting online users that a new ghost entered the map arena
    socket.broadcast.emit('newPlayer', players[socket.id]);

    // Step C: Listen for real-time input physics packages pushed from your client game.js
    socket.on('playerMovement', (movementData) => {
        if (players[socket.id]) {
            // Overwrite server variables with incoming client network coordinates
            players[socket.id].x = movementData.x;
            players[socket.id].y = movementData.y;
            players[socket.id].facingDirection = movementData.facingDirection;
            players[socket.id].isMoving = movementData.isMoving;
            players[socket.id].isJumping = movementData.isJumping;
            players[socket.id].isAttacking = movementData.isAttacking;
            players[socket.id].isCastingSpell = movementData.isCastingSpell;
            players[socket.id].currentFrame = movementData.currentFrame;

            // Instantly broadcast these custom shifts down to everyone else's browser screen layouts
            socket.broadcast.emit('playerMoved', players[socket.id]);
        }
    });

    // Step D: Handle graceful asset cleanup if someone closes their tab window session
    socket.on('disconnect', () => {
        console.log(`User disconnected: ${socket.id}`);

        // Wipe player object out of server memory arrays completely
        delete players[socket.id];

        // Order all remaining client engines to eliminate this ghost instance view layout
        io.emit('playerDisconnected', socket.id);
    });
});

// --- 4. CLOUD NETWORK HOST BOUND LISTEN PORT CONNECTOR ---
// Uses Render's dynamic host pipeline port or falls back to standard local port 3000
const PORT = process.env.PORT || 3000;

http.listen(PORT, () => {
    console.log(`Online Game Server is live running on port ${PORT}`);
});
