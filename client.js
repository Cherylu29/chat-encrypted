class EncryptedChat {
    constructor() {
        this.ws = null;
        this.clientId = null;
        this.isConnected = false;
        this.encryptedMessages = new Map(); // Almacena mensajes encriptados por ID

        this.initializeElements();
        this.bindEvents();
        this.connectWebSocket();
    }

    initializeElements() {
        // Elementos del DOM
        this.messageInput = document.getElementById('message-input');
        this.sendBtn = document.getElementById('send-btn');
        this.chatMessages = document.getElementById('chat-messages');
        this.encryptToggle = document.getElementById('encrypt-toggle');
        this.keyInputContainer = document.getElementById('key-input-container');
        this.encryptionKey = document.getElementById('encryption-key');
        this.decryptKey = document.getElementById('decrypt-key');
        this.decryptBtn = document.getElementById('decrypt-btn');
        this.statusIndicator = document.getElementById('status-indicator');
        this.statusText = document.getElementById('status-text');
    }

    bindEvents() {
        // Eventos de envío de mensajes
        this.sendBtn.addEventListener('click', () => this.sendMessage());
        this.messageInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.sendMessage();
        });

        // Eventos de encriptación
        this.encryptToggle.addEventListener('change', () => {
            this.toggleEncryption();
        });

        // Eventos de desencriptación
        this.decryptBtn.addEventListener('click', () => {
            this.decryptMessages();
        });

        // Eventos de teclado para claves
        this.encryptionKey.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.sendMessage();
        });

        this.decryptKey.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.decryptMessages();
        });
    }

    connectWebSocket() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}`;

        this.ws = new WebSocket(wsUrl);

        this.ws.onopen = () => {
            this.isConnected = true;
            this.updateConnectionStatus(true);
            console.log('Conectado al servidor WebSocket');
        };

        this.ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                this.handleWebSocketMessage(data);
            } catch (error) {
                console.error('Error procesando mensaje:', error);
            }
        };

        this.ws.onclose = () => {
            this.isConnected = false;
            this.updateConnectionStatus(false);
            console.log('Desconectado del servidor WebSocket');

            // Intentar reconectar después de 5 segundos
            setTimeout(() => {
                if (!this.isConnected) {
                    this.connectWebSocket();
                }
            }, 5000);
        };

        this.ws.onerror = (error) => {
            console.error('Error en WebSocket:', error);
            this.updateConnectionStatus(false);
        };
    }

    handleWebSocketMessage(data) {
        switch (data.type) {
            case 'connection':
                this.clientId = data.clientId;
                console.log('ID de cliente asignado:', this.clientId);
                break;

            case 'message':
                this.displayMessage(data.content, data.from, false, false);
                break;

            case 'encrypted_message':
                // Almacenar el mensaje encriptado
                this.encryptedMessages.set(data.originalEncrypted, {
                    from: data.from,
                    timestamp: data.timestamp
                });
                this.displayMessage(data.content, data.from, true, false);
                break;

            case 'decrypted_message':
                this.displayDecryptedMessage(data.originalMessage, data.decryptedContent);
                break;

            case 'decrypt_error':
                this.showNotification('Clave incorrecta o mensaje corrupto', 'error');
                break;

            case 'client_disconnected':
                this.showNotification('Un usuario se ha desconectado', 'info');
                break;
        }
    }

    sendMessage() {
        const content = this.messageInput.value.trim();
        if (!content || !this.isConnected) return;

        const isEncrypted = this.encryptToggle.checked;
        const key = this.encryptionKey.value.trim(); // Obtener la clave como string

        if (isEncrypted && !key) {
            this.showNotification('Por favor ingresa una clave para encriptar', 'warning');
            this.encryptionKey.focus();
            return;
        }

        const messageData = {
            type: isEncrypted ? 'encrypted_message' : 'message',
            content: content,
            from: this.clientId || 'Usuario',
            timestamp: new Date().toISOString(),
            key: isEncrypted ? key : null // Asegurarse de que la clave se envíe
        };

        this.ws.send(JSON.stringify(messageData));

        // Mostrar mensaje enviado
        this.displayMessage(content, 'Tú', false, true);

        // Limpiar campos
        this.messageInput.value = '';
        if (isEncrypted) {
            this.encryptionKey.value = '';
            this.encryptToggle.checked = false;
            this.toggleEncryption();
        }

        this.messageInput.focus();
    }

    encryptMessage(message, key) {
        // Implementa la encriptación utilizando el algoritmo que desees
        const iv = crypto.getRandomValues(new Uint8Array(16)); // Initialization vector
        const derivedKey = crypto.pbkdf2Sync(key, 'salt', 100000, 32, 'sha256');
        const cipher = crypto.createCipheriv('aes-256-cbc', derivedKey, iv);
        let encrypted = cipher.update(message, 'utf8', 'hex');
        encrypted += cipher.final('hex');
        return Array.from(iv).map(b => b.toString(16).padStart(2, '0')).join('') + ':' + encrypted; // Retorna IV + mensaje encriptado
    }

    displayMessage(content, from, isEncrypted, isSent) {
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${isSent ? 'sent' : 'received'}`;

        if (isEncrypted) {
            messageDiv.classList.add('encrypted');
        }

        const messageContent = document.createElement('div');
        messageContent.className = 'message-content';

        if (isEncrypted) {
            messageContent.innerHTML = `
                <i class="fas fa-lock"></i> Mensaje Encriptado
                <span class="encryption-badge">🔒</span>
            `;
        } else {
            messageContent.textContent = content;
        }

        const messageInfo = document.createElement('div');
        messageInfo.className = 'message-info';
        messageInfo.textContent = `${from} • ${this.formatTime(new Date())}`;

        messageDiv.appendChild(messageContent);
        messageDiv.appendChild(messageInfo);

        this.chatMessages.appendChild(messageDiv);
        this.scrollToBottom();
    }

    decryptMessages() {
        const key = this.decryptKey.value.trim();
        if (!key) {
            this.showNotification('Por favor ingresa una clave para desencriptar', 'warning');
            this.decryptKey.focus();
            return;
        }

        if (this.encryptedMessages.size === 0) {
            this.showNotification('No hay mensajes encriptados para desencriptar', 'info');
            return;
        }

        let decryptedCount = 0;
        this.encryptedMessages.forEach((messageData, encryptedMessage) => {
            const decryptedContent = this.decryptMessage(encryptedMessage, key);
            if (decryptedContent) {
                // Crear nuevo mensaje desencriptado
                const decryptedDiv = document.createElement('div');
                decryptedDiv.className = 'message received decrypted';

                const decryptedContentDiv = document.createElement('div');
                decryptedContentDiv.className = 'message-content';
                decryptedContentDiv.innerHTML = `
                    <i class="fas fa-unlock"></i> ${decryptedContent}
                    <span class="encryption-badge">🔓</span>
                `;

                const messageInfo = document.createElement('div');
                messageInfo.className = 'message-info';
                messageInfo.textContent = `${messageData.from} • ${this.formatTime(new Date())} • Desencriptado`;

                decryptedDiv.appendChild(decryptedContentDiv);
                decryptedDiv.appendChild(messageInfo);

                // Agregar el mensaje desencriptado al chat
                this.chatMessages.appendChild(decryptedDiv);
                decryptedCount++;
            }
        });

        this.decryptKey.value = '';

        if (decryptedCount > 0) {
            this.showNotification(`${decryptedCount} mensaje(s) desencriptado(s) correctamente`, 'success');
        } else {
            this.showNotification('No se pudo desencriptar ningún mensaje', 'error');
        }
    }

    decryptMessage(encryptedMessage, key) {
        const parts = encryptedMessage.split(':');
        if (parts.length !== 2) return null;

        const iv = new Uint8Array(parts[0].match(/.{1,2}/g).map(byte => parseInt(byte, 16)));
        const encrypted = parts[1];
        const derivedKey = crypto.pbkdf2Sync(key, 'salt', 100000, 32, 'sha256');
        const decipher = crypto.createDecipheriv('aes-256-cbc', derivedKey, iv);

        let decrypted = decipher.update(encrypted, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
    }

    toggleEncryption() {
        if (this.encryptToggle.checked) {
            this.keyInputContainer.style.display = 'block';
            this.encryptionKey.focus();
        } else {
            this.keyInputContainer.style.display = 'none';
            this.encryptionKey.value = '';
        }
    }

    updateConnectionStatus(connected) {
        if (connected) {
            this.statusIndicator.className = 'status-indicator status-online';
            this.statusText.textContent = 'Conectado';
        } else {
            this.statusIndicator.className = 'status-indicator status-offline';
            this.statusText.textContent = 'Desconectado';
        }
    }

    scrollToBottom() {
        this.chatMessages.scrollTop = this.chatMessages.scrollHeight;
    }

    formatTime(date) {
        return date.toLocaleTimeString('es-ES', {
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    showNotification(message, type = 'info') {
        // Crear notificación temporal
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.textContent = message;

        // Estilos para la notificación
        Object.assign(notification.style, {
            position: 'fixed',
            top: '20px',
            right: '20px',
            padding: '15px 20px',
            borderRadius: '8px',
            color: 'white',
            fontWeight: '600',
            zIndex: '1000',
            animation: 'slideInRight 0.3s ease-out',
            maxWidth: '300px',
            wordWrap: 'break-word'
        });

        // Colores según tipo
        switch (type) {
            case 'success':
                notification.style.background = 'linear-gradient(135deg, #48bb78, #38a169)';
                break;
            case 'error':
                notification.style.background = 'linear-gradient(135deg, #f56565, #e53e3e)';
                break;
            case 'warning':
                notification.style.background = 'linear-gradient(135deg, #ed8936, #dd6b20)';
                break;
            default:
                notification.style.background = 'linear-gradient(135deg, #667eea, #764ba2)';
        }

        document.body.appendChild(notification);

        // Remover después de 3 segundos
        setTimeout(() => {
            notification.style.animation = 'slideOutRight 0.3s ease-out';
            setTimeout(() => {
                if (notification.parentNode) {
                    notification.parentNode.removeChild(notification);
                }
            }, 300);
        }, 3000);
    }
}

// Agregar estilos CSS para las notificaciones
const notificationStyles = document.createElement('style');
notificationStyles.textContent = `
    @keyframes slideInRight {
        from {
            transform: translateX(100%);
            opacity: 0;
        }
        to {
            transform: translateX(0);
            opacity: 1;
        }
    }
    
    @keyframes slideOutRight {
        from {
            transform: translateX(0);
            opacity: 1;
        }
        to {
            transform: translateX(100%);
            opacity: 0;
        }
    }
`;
document.head.appendChild(notificationStyles);

// Inicializar la aplicación cuando se cargue la página
document.addEventListener('DOMContentLoaded', () => {
    new EncryptedChat();
});