const WebSocket = require('ws');
const crypto = require('crypto');
const http = require('http');
const fs = require('fs');
const path = require('path');

// Crear servidor HTTP
const server = http.createServer((req, res) => {
    let filePath = req.url === '/' ? '/index.html' : req.url;
    filePath = path.join(__dirname, filePath);

    const extname = path.extname(filePath);
    let contentType = 'text/html';

    switch (extname) {
        case '.js':
            contentType = 'text/javascript';
            break;
        case '.css':
            contentType = 'text/css';
            break;
        case '.json':
            contentType = 'application/json';
            break;
    }

    fs.readFile(filePath, (error, content) => {
        if (error) {
            if (error.code === 'ENOENT') {
                res.writeHead(404);
                res.end('Archivo no encontrado');
            } else {
                res.writeHead(500);
                res.end('Error del servidor: ' + error.code);
            }
        } else {
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(content, 'utf-8');
        }
    });
});

// Crear servidor WebSocket
const wss = new WebSocket.Server({ server });

// Almacenar conexiones activas
const clients = new Map();

// Función para encriptar mensajes
function encryptMessage(message, key) {
    try {
        if (!key) throw new Error('Clave no proporcionada');

        // Generar un IV (Initialization Vector) aleatorio
        const iv = crypto.randomBytes(16);
        // Crear clave derivada usando PBKDF2
        const derivedKey = crypto.pbkdf2Sync(key, 'salt', 100000, 32, 'sha256');
        // Crear cipher usando createCipheriv (método moderno)
        const cipher = crypto.createCipheriv('aes-256-cbc', derivedKey, iv);

        let encrypted = cipher.update(message, 'utf8', 'hex');
        encrypted += cipher.final('hex');

        // Retornar IV + mensaje encriptado (necesario para desencriptar)
        return iv.toString('hex') + ':' + encrypted;
    } catch (error) {
        console.error('Error encriptando:', error);
        return null;
    }
}

// Función para desencriptar mensajes
function decryptMessage(encryptedMessage, key) {
    try {
        if (!key) throw new Error('Clave no proporcionada');

        // Separar IV y mensaje encriptado
        const parts = encryptedMessage.split(':');
        if (parts.length !== 2) return null;

        const iv = Buffer.from(parts[0], 'hex');
        const encrypted = parts[1];

        // Crear clave derivada usando PBKDF2
        const derivedKey = crypto.pbkdf2Sync(key, 'salt', 100000, 32, 'sha256');
        // Crear decipher usando createDecipheriv (método moderno)
        const decipher = crypto.createDecipheriv('aes-256-cbc', derivedKey, iv);

        let decrypted = decipher.update(encrypted, 'hex', 'utf8');
        decrypted += decipher.final('utf8');

        return decrypted;
    } catch (error) {
        console.error('Error desencriptando:', error);
        return null; // Clave incorrecta o mensaje corrupto
    }
}

wss.on('connection', (ws) => {
    const clientId = Date.now().toString();
    clients.set(clientId, ws);

    console.log(`Cliente conectado: ${clientId}`);

    // Enviar ID único al cliente
    ws.send(JSON.stringify({
        type: 'connection',
        clientId: clientId
    }));

    // Enviar lista de clientes conectados
    const connectedClients = Array.from(clients.keys()).filter(id => id !== clientId);
    ws.send(JSON.stringify({
        type: 'clients',
        clients: connectedClients
    }));

    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message);

            switch (data.type) {
                case 'message':
                    // Mensaje normal
                    broadcastMessage({
                        type: 'message',
                        from: data.from,
                        content: data.content,
                        timestamp: new Date().toISOString(),
                        encrypted: false
                    });
                    break;

                case 'encrypted_message':
                    // Mensaje encriptado
                    const encryptedContent = encryptMessage(data.content, data.key);
                    if (encryptedContent) {
                        broadcastMessage({
                            type: 'encrypted_message',
                            from: data.from,
                            content: '🔒 Mensaje Encriptado 🔒', // Mostrar como asteriscos
                            originalEncrypted: encryptedContent, // Guardar el contenido encriptado real
                            timestamp: new Date().toISOString(),
                            encrypted: true,
                        });
                    } else {
                        ws.send(JSON.stringify({
                            type: 'encrypt_error',
                            message: 'Error al encriptar el mensaje'
                        }));
                    }
                    break;

                case 'decrypt_message':
                    // Solicitud para desencriptar mensaje
                    const decryptedContent = decryptMessage(data.encryptedContent, data.key);
                    if (decryptedContent) {
                        ws.send(JSON.stringify({
                            type: 'decrypted_message',
                            originalMessage: data.originalMessage,
                            decryptedContent: decryptedContent,
                        }));
                    } else {
                        ws.send(JSON.stringify({
                            type: 'decrypt_error',
                            message: 'Clave incorrecta o mensaje corrupto'
                        }));
                    }
                    break;
            }
        } catch (error) {
            console.error('Error procesando mensaje:', error);
            ws.send(JSON.stringify({
                type: 'error',
                message: 'Error en el procesamiento del mensaje.'
            }));
        }
    });

    ws.on('close', () => {
        clients.delete(clientId);
        console.log(`Cliente desconectado: ${clientId}`);

        // Notificar a otros clientes
        broadcastMessage({
            type: 'client_disconnected',
            clientId: clientId
        });
    });

    ws.on('error', (error) => {
        console.error('Error en WebSocket:', error);
        clients.delete(clientId);
    });
});

function broadcastMessage(message) {
    clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify(message));
        }
    });
}

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
    console.log(`Servidor ejecutándose en http://localhost:${PORT}`);
    console.log(`WebSocket disponible en ws://localhost:${PORT}`);
});