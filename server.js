// ==========================================
// 1. DEPENDENCIES
// ==========================================
const express = require("express");
const app = express();
const http = require("http").createServer(app);

const io = require("socket.io")(http, {
    cors: { origin: "*" }
});

// ==========================================
// 2. STATIC FILES
// ==========================================
app.use(express.static(__dirname));

// ==========================================
// 3. GAME STATE
// ==========================================
let players = {};

// Stores all private rooms
let privateRooms = {};

// ==========================================
// 4. SOCKET SYSTEM
// ==========================================


function generateRoomCode() {

    const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    let code = "";

    for (let i = 0; i < 6; i++) {

        code += letters[Math.floor(Math.random() * letters.length)];

    }

    return code;

}



io.on("connection", (socket) => {

    console.log("User connected:", socket.id);

    // -----------------------------
    // CREATE PRIVATE ROOM
    // -----------------------------
    socket.on("create-private-room", () => {

        let roomCode;

        do {

            roomCode = generateRoomCode();

        } while (privateRooms[roomCode]);

        privateRooms[roomCode] = {
            host: socket.id,
            players: [socket.id]
        };

        socket.join(roomCode);

        socket.roomId = roomCode;

        console.log("Private room created:", roomCode);

        socket.emit("private-room-created", roomCode);

    });

    // -----------------------------
    // JOIN ROOM (IMPORTANT FIX)
    // -----------------------------
    socket.on("join-private-room", (roomCode) => {

        socket.join(roomCode);

        socket.roomId = roomCode;

        console.log(socket.id + " joined private room " + roomCode);

        socket.emit("joined-private-room", roomCode);

        socket.to(roomCode).emit("user-joined", socket.id);

    });

    // -----------------------------
    // CREATE PLAYER ON CONNECT
    // (DO NOT RELY ON ROOM YET)
    // -----------------------------
    const spawnX = Math.random() > 0.5 ? 100 : 600;

    players[socket.id] = {
        id: socket.id,
        x: spawnX,
        y: 272,
        facingDirection: 1,

        isMoving: false,
        isJumping: false,
        isAttacking: false,
        isCastingSpell: false,

        currentFrame: 0,
        username: ""
    };

    // Send all players to new client
    socket.emit("currentPlayers", players);

    // Notify others
    socket.broadcast.emit("newPlayer", players[socket.id]);

    // -----------------------------
    // USERNAME SYSTEM (NEW FIX)
    // -----------------------------
    socket.on("set-username", (name) => {
        if (!players[socket.id]) return;

        players[socket.id].username = name || "Player";

        // instantly broadcast updated player
        io.emit("playerMoved", players[socket.id]);
    });

    socket.on("request-current-players", () => {
        socket.emit("currentPlayers", players);
    });
    // -----------------------------
    // MOVEMENT UPDATES
    // -----------------------------
    socket.on("playerMovement", (data) => {

        if (!players[socket.id]) return;

        players[socket.id].x = data.x;
        players[socket.id].y = data.y;

        players[socket.id].facingDirection = data.facingDirection;
        players[socket.id].isMoving = data.isMoving;
        players[socket.id].isJumping = data.isJumping;
        players[socket.id].isAttacking = data.isAttacking;
        players[socket.id].isCastingSpell = data.isCastingSpell;
        players[socket.id].currentFrame = data.currentFrame;

        // broadcast to everyone
        io.emit("playerMoved", players[socket.id]);
    });

    // -----------------------------
    // WEBRTC SIGNALLING
    // -----------------------------
    socket.on("webrtc-offer", ({ target, offer }) => {

        io.to(target).emit("webrtc-offer", {
            sender: socket.id,
            offer
        });

    });

    socket.on("webrtc-answer", ({ target, answer }) => {

        io.to(target).emit("webrtc-answer", {
            sender: socket.id,
            answer
        });

    });

    socket.on("webrtc-ice-candidate", ({ target, candidate }) => {

        io.to(target).emit("webrtc-ice-candidate", {
            sender: socket.id,
            candidate
        });

    });

    // -----------------------------
    // DISCONNECT
    // -----------------------------
    socket.on("disconnect", () => {

        console.log("User disconnected:", socket.id);

        delete players[socket.id];

        io.emit("playerDisconnected", socket.id);
    });
});

// ==========================================
// 5. SERVER START
// ==========================================
const PORT = process.env.PORT || 3000;

http.listen(PORT, () => {
    console.log("Server running on port", PORT);
});
