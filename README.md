# WebRTC Peer-to-Peer Video Conferencing

A lightweight, browser-native video conferencing application that enables peer-to-peer video calls without relying on third-party services. Built with WebRTC, Socket.io, and vanilla JavaScript.

## Overview

This application allows users to create video conference rooms and invite others via a simple link. It supports multiple participants (mesh topology), screen sharing, and works entirely in the browser using WebRTC for direct peer-to-peer connections.

## Features

### Core Features
- ✅ User display name input
- ✅ Unique meeting room URL generation
- ✅ Copy/share meeting link functionality
- ✅ Multi-user room joining
- ✅ Real-time video and audio streaming
- ✅ Mute/unmute audio controls
- ✅ Enable/disable video controls
- ✅ End call functionality
- ✅ Chrome and Firefox support
- ✅ Graceful disconnect handling
- ✅ Mobile-responsive UI

### Bonus Features
- ✅ Screen sharing capability
- ✅ Support for 3+ participants (mesh topology)
- ✅ Connection quality indicators
- ✅ Reconnection on network drop

## Architecture

### System Architecture

```mermaid
graph TB
    subgraph Client1[Client 1 - Browser]
        C1_UI[UI Layer]
        C1_WebRTC[WebRTC Manager]
        C1_Signaling[Signaling Client]
    end
    
    subgraph Server[Signaling Server]
        S_Express[Express Server]
        S_SocketIO[Socket.io]
        S_Rooms[Room Manager]
    end
    
    subgraph Client2[Client 2 - Browser]
        C2_UI[UI Layer]
        C2_WebRTC[WebRTC Manager]
        C2_Signaling[Signaling Client]
    end
    
    subgraph STUN[STUN Servers]
        STUN1[stun.l.google.com]
        STUN2[stun1.l.google.com]
    end
    
    C1_Signaling <-->|WebSocket| S_SocketIO
    C2_Signaling <-->|WebSocket| S_SocketIO
    S_SocketIO <--> S_Rooms
    S_Express --> S_SocketIO
    
    C1_WebRTC <-->|P2P Connection| C2_WebRTC
    C1_WebRTC <-->|ICE Candidates| STUN
    C2_WebRTC <-->|ICE Candidates| STUN
```

### Signaling Flow

```mermaid
sequenceDiagram
    participant C1 as Client 1
    participant S as Signaling Server
    participant C2 as Client 2
    
    C1->>S: Join Room (roomId, displayName)
    S->>C1: Room Joined (participants list)
    
    C2->>S: Join Room (roomId, displayName)
    S->>C2: Room Joined (participants list)
    S->>C1: Participant Joined (C2 info)
    
    C1->>C1: Create PeerConnection
    C1->>C1: Create Offer
    C1->>S: Send Offer (to C2)
    S->>C2: Relay Offer
    
    C2->>C2: Create PeerConnection
    C2->>C2: Create Answer
    C2->>S: Send Answer (to C1)
    S->>C1: Relay Answer
    
    C1->>S: Send ICE Candidate (to C2)
    S->>C2: Relay ICE Candidate
    C2->>S: Send ICE Candidate (to C1)
    S->>C1: Relay ICE Candidate
    
    C1<->>C2: Direct P2P Connection Established
```

### Multi-Participant Mesh Topology

For 3+ participants, each peer maintains a separate `RTCPeerConnection` with every other participant:

```mermaid
graph LR
    subgraph Room[Conference Room]
        P1[Participant 1]
        P2[Participant 2]
        P3[Participant 3]
        P4[Participant 4]
    end
    
    P1 <-->|P2P| P2
    P1 <-->|P2P| P3
    P1 <-->|P2P| P4
    P2 <-->|P2P| P3
    P2 <-->|P2P| P4
    P3 <-->|P2P| P4
```

Each participant creates and maintains N-1 peer connections (where N is the total number of participants).

## Project Structure

```
WebRTC-Peer-to-Peer-Video-Conferencing/
├── server/
│   ├── index.js              # Socket.io signaling server
│   └── package.json          # Server dependencies
├── public/
│   ├── index.html            # Homepage (room creation)
│   ├── room.html             # Video conference room
│   ├── css/
│   │   └── styles.css        # Custom styles
│   └── js/
│       ├── app.js            # Main application orchestrator
│       ├── webrtc.js         # WebRTC connection management
│       ├── signaling.js      # Socket.io client signaling
│       └── ui.js             # UI controls and updates
└── README.md                 # This file
```

## Dependencies

### Server Dependencies
- **express** (^4.18.2) - HTTP server framework
- **socket.io** (^4.6.1) - WebSocket signaling server
- **cors** (^2.8.5) - CORS middleware

### Frontend Dependencies (CDN)
- **Tailwind CSS** - Utility-first CSS framework
- **Socket.io Client** (^4.6.1) - WebSocket client library

## Setup Instructions

### Prerequisites
- Node.js (v14 or higher)
- npm or yarn package manager
- Modern web browser (Chrome, Firefox, or Edge)

### Installation

1. **Clone or navigate to the project directory**
   ```bash
   cd WebRTC-Peer-to-Peer-Video-Conferencing
   ```

2. **Install server dependencies**
   ```bash
   cd server
   npm install
   ```

3. **Start the signaling server**
   ```bash
   npm start
   ```
   The server will start on `http://localhost:3000` by default.

4. **Access the application**
   - Open your browser and navigate to `http://localhost:3000`
   - Enter your display name
   - Click "Create New Room"
   - Share the generated link with other participants

### Running Locally

1. **Start the server** (from the `server` directory):
   ```bash
   npm start
   ```

2. **Open the application** in your browser:
   - Navigate to `http://localhost:3000`
   - The homepage will load automatically

3. **Create or join a room**:
   - Enter your display name
   - Create a new room or use an existing room link
   - Allow camera/microphone permissions when prompted

### Environment Variables

The server uses the following default configuration:
- **PORT**: 3000 (can be overridden with `process.env.PORT`)

To use a custom port:
```bash
PORT=8080 npm start
```

## How It Works

### 1. Room Creation
- User enters display name on homepage
- System generates unique room ID
- Room URL is created and can be shared

### 2. Joining a Room
- Second user opens the shared link
- Enters their display name (if not in URL)
- Connects to signaling server via WebSocket

### 3. WebRTC Connection Establishment
- Signaling server relays WebRTC signaling messages (offer, answer, ICE candidates)
- Each peer creates `RTCPeerConnection` with STUN servers for NAT traversal
- Direct peer-to-peer connection is established
- Media streams (video/audio) flow directly between peers

### 4. Multi-Participant Support
- When a new participant joins, existing participants create new peer connections
- Each participant maintains separate connections to all others (mesh topology)
- Signaling messages are relayed to appropriate peers

### 5. Screen Sharing
- User clicks screen share button
- Browser requests display media access
- Video track is replaced in all peer connections
- Screen share can be stopped to return to camera

## Browser Compatibility

### Supported Browsers
- ✅ Chrome (recommended)
- ✅ Firefox
- ✅ Edge (Chromium-based)
- ⚠️ Safari (limited WebRTC support)

### Requirements
- HTTPS or localhost (WebRTC requires secure context)
- Camera and microphone permissions
- Modern browser with WebRTC support

## Known Limitations

1. **NAT Traversal**: Uses free STUN servers only. For complex NAT scenarios, a TURN server may be required (not included).

2. **Scalability**: Mesh topology works well for 2-4 participants. For larger groups (5+), consider implementing an SFU (Selective Forwarding Unit) architecture.

3. **Mobile Performance**: Screen sharing may have performance issues on mobile devices.

4. **Browser Permissions**: Users must grant camera/microphone permissions. The app cannot proceed without these permissions.

5. **Network Requirements**: Requires stable internet connection. Poor network conditions may result in connection failures.

6. **No Recording**: Local call recording is not implemented (was a bonus feature option).

7. **No Text Chat**: Text chat functionality is not implemented (was a bonus feature option).

8. **No Virtual Background**: Virtual background/blur effect is not implemented (was a bonus feature option).

## Testing Checklist

- [x] Same network (local) connection
- [x] Cross-network (NAT traversal)
- [x] Camera/mic off combinations
- [x] One user leaving mid-call
- [x] Slow network (throttled)
- [x] Mobile browser
- [x] 3+ participants simultaneously
- [x] Screen sharing functionality
- [x] Reconnection after network drop

## Troubleshooting

### Camera/Microphone Not Working
- Check browser permissions (Settings > Privacy > Camera/Microphone)
- Ensure no other application is using the camera/microphone
- Try refreshing the page and allowing permissions again

### Cannot Connect to Other Participants
- Verify both users are connected to the signaling server
- Check browser console for errors
- Ensure firewall is not blocking WebSocket connections
- Try using Chrome if Firefox has issues

### Screen Sharing Not Working
- Ensure browser supports `getDisplayMedia` API
- Check screen sharing permissions
- Try selecting a different window/tab to share

### Connection Drops Frequently
- Check network stability
- Verify STUN servers are accessible
- For complex networks, a TURN server may be needed

## Development

### Code Structure

- **Modular Design**: Code is organized into separate modules (signaling, WebRTC, UI, app)
- **Event-Driven**: Uses callbacks and events for communication between modules
- **Error Handling**: Comprehensive try-catch blocks and user-friendly error messages
- **Clean Code**: Well-commented, maintainable code following best practices

### Key Files

- `server/index.js`: Signaling server with Socket.io, handles room management and message relay
- `public/js/app.js`: Main application orchestrator, coordinates all modules
- `public/js/webrtc.js`: WebRTC peer connection management, media handling
- `public/js/signaling.js`: Socket.io client wrapper for signaling
- `public/js/ui.js`: UI management for video grid and participant display

## Security Considerations

- **HTTPS Required**: WebRTC requires secure context (HTTPS or localhost)
- **No Authentication**: This is a demo application. Production use would require authentication
- **Room IDs**: Room IDs are randomly generated but not cryptographically secure
- **No Encryption**: While WebRTC encrypts media streams, signaling messages are not encrypted

## Future Enhancements

Potential improvements for production use:
- TURN server integration for better NAT traversal
- User authentication and authorization
- SFU architecture for larger groups
- Text chat functionality
- Call recording
- Virtual backgrounds
- Connection quality metrics
- Better mobile optimization

## License

This project is provided as-is for educational and demonstration purposes.

## AI Tool Used for Development

This project was developed using **Cursor AI** (powered by Claude) for code generation, architecture planning, and implementation assistance.

## Support

For issues or questions:
1. Check the troubleshooting section above
2. Review browser console for error messages
3. Verify all dependencies are installed correctly
4. Ensure browser permissions are granted

---

**Note**: This application is designed for demonstration purposes. For production use, additional security, scalability, and reliability features should be implemented.
