const { getToken } = require("next-auth/jwt");

function parseCookies(cookieHeader = "") {
    return Object.fromEntries(
        cookieHeader
            .split(";")
            .map((cookie) => {
                const separator = cookie.indexOf("=");
                if (separator < 0) {
                    return ["", ""];
                }

                return [
                    cookie.slice(0, separator).trim(),
                    decodeURIComponent(cookie.slice(separator + 1).trim()),
                ];
            })
            .filter(([name]) => name)
    );
}

async function authenticateSocket(socket, next) {
    try {
        const token = await getToken({
            req: {
                headers: socket.request.headers,
                cookies: parseCookies(socket.request.headers.cookie),
            },
            secret: process.env.NEXTAUTH_SECRET,
        });

        if (!token?.id && !token?.sub) {
            return next(new Error("Authentication required"));
        }

        socket.userId = token.id || token.sub;
        socket.userName = token.name || "Anonymous";
        socket.userEmail = token.email;
        socket.userImage = token.picture || token.image;

        next();
    } catch (error) {
        console.error("Socket authentication error:", error);
        next(new Error("Authentication failed"));
    }
}

module.exports = { authenticateSocket };
