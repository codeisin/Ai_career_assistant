const { Router } = require('express')
const authController = require("../controllers/auth.controller")
const { authUser } = require("../middlewares/auth.middleware")

const authRouter = Router()

authRouter.post("/register", authController.registerUserController)
authRouter.post("/login", authController.loginUserController)
authRouter.get("/get-me", authUser, authController.getMeController)
authRouter.get("/logout", authUser, authController.logoutUserController)

module.exports = authRouter