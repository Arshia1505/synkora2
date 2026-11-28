import { encode } from "next-auth/jwt";

const { authenticateSocket } = require("../lib/socket-auth");

describe("Socket authentication", () => {
    const cookieName = "next-auth.session-token";
    const secret = "test-secret-for-socket-auth";

    beforeEach(() => {
        process.env.NEXTAUTH_SECRET = secret;
        delete process.env.NEXTAUTH_URL;
    });

    test("authenticates a Socket.IO request using the NextAuth cookie", async () => {
        const sessionToken = await encode({
            token: { id: "user-1", name: "Test User" },
            secret,
            maxAge: 60,
        });
        const socket = {
            request: {
                headers: { cookie: `${cookieName}=${sessionToken}` },
            },
        };
        const next = jest.fn();

        await authenticateSocket(socket, next);

        expect(socket.userId).toBe("user-1");
        expect(socket.userName).toBe("Test User");
        expect(next).toHaveBeenCalledWith();
    });

    test("rejects a request without a valid NextAuth cookie", async () => {
        const socket = { request: { headers: {} } };
        const next = jest.fn();

        await authenticateSocket(socket, next);

        expect(next).toHaveBeenCalledWith(expect.objectContaining({
            message: "Authentication required",
        }));
    });
});
