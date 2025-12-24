const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');

const app = express();
const server = http.createServer(app);

// Configure CORS for Socket.io
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// Store room participants
const rooms = new Map();

// Socket.io connection handling
io.on('connection', (socket) => {
  console.log(`User connected: ${socket.id}`);

  // Handle room creation/joining
  socket.on('join-room', (data) => {
    const { roomId, displayName } = data;
    
    if (!roomId || !displayName) {
      socket.emit('error', { message: 'Room ID and display name are required' });
      return;
    }

    // Join the room
    socket.join(roomId);
    
    // Initialize room if it doesn't exist
    if (!rooms.has(roomId)) {
      rooms.set(roomId, new Map());
    }
    
    const room = rooms.get(roomId);
    
    // Store participant info
    room.set(socket.id, {
      socketId: socket.id,
      displayName: displayName,
      joinedAt: new Date()
    });

    // Get list of existing participants (excluding self)
    const participants = Array.from(room.values())
      .filter(p => p.socketId !== socket.id)
      .map(p => ({ socketId: p.socketId, displayName: p.displayName }));

    // Notify the new participant about existing participants
    socket.emit('room-joined', {
      roomId,
      participants,
      yourSocketId: socket.id
    });

    // Notify other participants about the new joiner
    socket.to(roomId).emit('participant-joined', {
      socketId: socket.id,
      displayName: displayName
    });

    console.log(`User ${socket.id} (${displayName}) joined room ${roomId}`);
  });

  // Relay WebRTC offer
  socket.on('offer', (data) => {
    const { offer, targetSocketId, roomId } = data;
    socket.to(targetSocketId).emit('offer', {
      offer,
      fromSocketId: socket.id
    });
  });

  // Relay WebRTC answer
  socket.on('answer', (data) => {
    const { answer, targetSocketId } = data;
    socket.to(targetSocketId).emit('answer', {
      answer,
      fromSocketId: socket.id
    });
  });

  // Relay ICE candidate
  socket.on('ice-candidate', (data) => {
    const { candidate, targetSocketId } = data;
    socket.to(targetSocketId).emit('ice-candidate', {
      candidate,
      fromSocketId: socket.id
    });
  });

  // Handle disconnection
  socket.on('disconnect', () => {
    console.log(`User disconnected: ${socket.id}`);
    
    // Find and remove from all rooms
    for (const [roomId, room] of rooms.entries()) {
      if (room.has(socket.id)) {
        const participant = room.get(socket.id);
        room.delete(socket.id);
        
        // Notify other participants
        socket.to(roomId).emit('participant-left', {
          socketId: socket.id,
          displayName: participant.displayName
        });

        // Clean up empty rooms
        if (room.size === 0) {
          rooms.delete(roomId);
          console.log(`Room ${roomId} deleted (empty)`);
        }
        
        break;
      }
    }
  });
});

// Serve homepage
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Serve room page
app.get('/room/:roomId', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/room.html'));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Signaling server running on port ${PORT}`);
  console.log(`Access the app at http://localhost:${PORT}`);
});

