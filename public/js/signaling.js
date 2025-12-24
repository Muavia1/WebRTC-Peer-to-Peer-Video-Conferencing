/**
 * Signaling Client - Handles Socket.io communication for WebRTC signaling
 */

class SignalingClient {
    constructor() {
        this.socket = null;
        this.connected = false;
        this.roomId = null;
        this.displayName = null;
        this.socketId = null;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.reconnectDelay = 1000;
        this.callbacks = {
            onConnected: null,
            onDisconnected: null,
            onRoomJoined: null,
            onParticipantJoined: null,
            onParticipantLeft: null,
            onOffer: null,
            onAnswer: null,
            onIceCandidate: null,
            onError: null
        };
    }

    /**
     * Connect to signaling server
     */
    connect(serverUrl = '') {
        if (!serverUrl) {
            serverUrl = window.location.origin;
        }

        console.log('Connecting to signaling server:', serverUrl);
        console.log('Socket.io available:', typeof io !== 'undefined');
        
        if (typeof io === 'undefined') {
            console.error('Socket.io library not loaded!');
            if (this.callbacks.onError) {
                this.callbacks.onError({
                    type: 'library',
                    message: 'Socket.io library not loaded. Please refresh the page.'
                });
            }
            return;
        }
        
        this.socket = io(serverUrl, {
            reconnection: true,
            reconnectionDelay: this.reconnectDelay,
            reconnectionAttempts: this.maxReconnectAttempts,
            transports: ['websocket', 'polling']
        });

        this.setupEventHandlers();
        console.log('Socket.io connection initiated');
    }

    /**
     * Setup Socket.io event handlers
     */
    setupEventHandlers() {
        // Connection events
        this.socket.on('connect', () => {
            console.log('Socket.io connected to signaling server, socket ID:', this.socket.id);
            this.connected = true;
            this.reconnectAttempts = 0;
            if (this.callbacks.onConnected) {
                console.log('Calling onConnected callback');
                this.callbacks.onConnected();
            } else {
                console.warn('onConnected callback not set');
            }
        });

        this.socket.on('disconnect', (reason) => {
            console.log('Disconnected from signaling server:', reason);
            this.connected = false;
            if (this.callbacks.onDisconnected) {
                this.callbacks.onDisconnected(reason);
            }

            // Attempt reconnection if not intentional
            if (reason === 'io server disconnect') {
                // Server disconnected, reconnect manually
                this.socket.connect();
            }
        });

        this.socket.on('connect_error', (error) => {
            console.error('❌ Socket.io connection error:', error);
            console.error('Error details:', {
                message: error.message,
                type: error.type,
                description: error.description
            });
            this.reconnectAttempts++;
            console.log(`Reconnect attempt ${this.reconnectAttempts} of ${this.maxReconnectAttempts}`);
            
            if (this.reconnectAttempts === 1) {
                // Show error on first attempt
                if (this.callbacks.onError) {
                    this.callbacks.onError({
                        type: 'connection',
                        message: `Cannot connect to server. Error: ${error.message || 'Connection refused'}. Please make sure the server is running.`
                    });
                }
            }
            
            if (this.reconnectAttempts >= this.maxReconnectAttempts) {
                if (this.callbacks.onError) {
                    this.callbacks.onError({
                        type: 'connection',
                        message: `Failed to connect after ${this.maxReconnectAttempts} attempts. Please:\n1. Check if server is running (cd server && npm start)\n2. Verify server URL: ${window.location.origin}\n3. Check firewall/network settings`
                    });
                }
            }
        });

        // Room events
        this.socket.on('room-joined', (data) => {
            console.log('Received room-joined event from server:', data);
            this.roomId = data.roomId;
            this.socketId = data.yourSocketId;
            if (this.callbacks.onRoomJoined) {
                console.log('Calling onRoomJoined callback');
                this.callbacks.onRoomJoined(data);
            } else {
                console.warn('onRoomJoined callback not set!');
            }
        });

        this.socket.on('participant-joined', (data) => {
            console.log('Participant joined:', data);
            if (this.callbacks.onParticipantJoined) {
                this.callbacks.onParticipantJoined(data);
            }
        });

        this.socket.on('participant-left', (data) => {
            console.log('Participant left:', data);
            if (this.callbacks.onParticipantLeft) {
                this.callbacks.onParticipantLeft(data);
            }
        });

        // WebRTC signaling events
        this.socket.on('offer', (data) => {
            console.log('Received offer from:', data.fromSocketId);
            if (this.callbacks.onOffer) {
                this.callbacks.onOffer(data.offer, data.fromSocketId);
            }
        });

        this.socket.on('answer', (data) => {
            console.log('Received answer from:', data.fromSocketId);
            if (this.callbacks.onAnswer) {
                this.callbacks.onAnswer(data.answer, data.fromSocketId);
            }
        });

        this.socket.on('ice-candidate', (data) => {
            console.log('Received ICE candidate from:', data.fromSocketId);
            if (this.callbacks.onIceCandidate) {
                this.callbacks.onIceCandidate(data.candidate, data.fromSocketId);
            }
        });

        // Error events
        this.socket.on('error', (error) => {
            console.error('Signaling error:', error);
            if (this.callbacks.onError) {
                this.callbacks.onError(error);
            }
        });
    }

    /**
     * Join a room
     */
    joinRoom(roomId, displayName) {
        console.log('Attempting to join room:', roomId, 'with name:', displayName);
        console.log('Connection status:', this.connected, 'Socket connected:', this.socket && this.socket.connected);
        
        if (!this.connected && (!this.socket || !this.socket.connected)) {
            console.error('Not connected to signaling server');
            if (this.callbacks.onError) {
                this.callbacks.onError({
                    type: 'connection',
                    message: 'Not connected to signaling server. Please wait for connection.'
                });
            }
            // Try to wait for connection
            if (this.socket) {
                this.socket.once('connect', () => {
                    console.log('Connected, retrying join room');
                    this.joinRoom(roomId, displayName);
                });
            }
            return;
        }

        this.roomId = roomId;
        this.displayName = displayName;
        console.log('Emitting join-room event');
        this.socket.emit('join-room', { roomId, displayName });
    }

    /**
     * Send WebRTC offer
     */
    sendOffer(offer, targetSocketId) {
        if (!this.connected) {
            console.error('Not connected to signaling server');
            return;
        }
        this.socket.emit('offer', {
            offer,
            targetSocketId,
            roomId: this.roomId
        });
    }

    /**
     * Send WebRTC answer
     */
    sendAnswer(answer, targetSocketId) {
        if (!this.connected) {
            console.error('Not connected to signaling server');
            return;
        }
        this.socket.emit('answer', {
            answer,
            targetSocketId,
            roomId: this.roomId
        });
    }

    /**
     * Send ICE candidate
     */
    sendIceCandidate(candidate, targetSocketId) {
        if (!this.connected) {
            console.error('Not connected to signaling server');
            return;
        }
        this.socket.emit('ice-candidate', {
            candidate,
            targetSocketId,
            roomId: this.roomId
        });
    }

    /**
     * Leave room and disconnect
     */
    disconnect() {
        if (this.socket) {
            this.socket.disconnect();
            this.connected = false;
            this.roomId = null;
            this.displayName = null;
            this.socketId = null;
        }
    }

    /**
     * Register callback functions
     */
    on(event, callback) {
        if (this.callbacks.hasOwnProperty(`on${event.charAt(0).toUpperCase() + event.slice(1)}`)) {
            this.callbacks[`on${event.charAt(0).toUpperCase() + event.slice(1)}`] = callback;
        } else {
            console.warn(`Unknown event: ${event}`);
        }
    }

    /**
     * Check if connected
     */
    isConnected() {
        const result = this.connected && this.socket && this.socket.connected;
        console.log('isConnected check:', {
            connected: this.connected,
            hasSocket: !!this.socket,
            socketConnected: this.socket ? this.socket.connected : false,
            result: result
        });
        return result;
    }
}

