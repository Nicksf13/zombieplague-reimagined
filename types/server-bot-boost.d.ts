interface ZPServerPlayer {
    GetEyeTrace(this: ZPServerPlayer): GLuaTrace;
    GetGroundEntity(this: ZPServerPlayer): GLuaEntity;
    Crouching(this: ZPServerPlayer): boolean;
}
