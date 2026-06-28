import { useContext, useEffect } from "react";
import { AuthContext } from "../auth.context";
import { login, register, logout, getMe } from "../services/auth.api";



export const useAuth = () => {

    const context = useContext(AuthContext)
    const { user, setUser, loading, setLoading } = context


    const handleLogin = async ({ email, password }) => {
        const normalizedEmail = (email || "").trim()
        const normalizedPassword = (password || "").trim()

        if (!normalizedEmail || !normalizedPassword) {
            return {
                success: false,
                message: "Please enter both email and password."
            }
        }

        setLoading(true)
        try {
            const data = await login({ email: normalizedEmail, password: normalizedPassword })
            setUser(data.user)
            return { success: true, user: data.user }
        } catch (err) {
            return {
                success: false,
                message: err?.response?.data?.message || "Login failed. Please try again."
            }
        } finally {
            setLoading(false)
        }
    }

    const handleRegister = async ({ username, email, password }) => {
        const normalizedUsername = (username || "").trim()
        const normalizedEmail = (email || "").trim()
        const normalizedPassword = (password || "").trim()

        if (!normalizedUsername || !normalizedEmail || !normalizedPassword) {
            return {
                success: false,
                message: "Please enter username, email, and password."
            }
        }

        setLoading(true)
        try {
            const data = await register({
                username: normalizedUsername,
                email: normalizedEmail,
                password: normalizedPassword
            })
            setUser(data.user)
            return { success: true, user: data.user }
        } catch (err) {
            return {
                success: false,
                message: err?.response?.data?.message || "Registration failed. Please try again."
            }
        } finally {
            setLoading(false)
        }
    }

    const handleLogout = async () => {
        setLoading(true)
        try {
            const data = await logout()
            setUser(null)
        } catch (err) {

        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {

        const getAndSetUser = async () => {
            try {

                const data = await getMe()
                setUser(data.user)
            } catch (err) { } finally {
                setLoading(false)
            }
        }

        getAndSetUser()

    }, [])

    return { user, loading, handleRegister, handleLogin, handleLogout }
}