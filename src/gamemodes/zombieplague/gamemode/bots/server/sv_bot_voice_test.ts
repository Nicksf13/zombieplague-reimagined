export {};

timer.Create("ZPBotVoiceTest", 3, 0, () => {
    if (!cvars.Bool("zp_voice_bot_test", false) || !cvars.Bool("zp_voice_local", true)) return;
    const listeners = player.GetHumans();
    if (listeners.length === 0) return;

    for (const bot of player.GetBots()) {
        if (!IsValid(bot) || !bot.Alive()) continue;
        const recipients = listeners.filter(listener => {
            const [canHear, positional] = hook.Run("PlayerCanHearPlayersVoice", listener, bot);
            return canHear === true && positional === true;
        });
        if (recipients.length === 0) continue;

        // One source per interval makes the direction easy to identify with several bots present.
        const filter = RecipientFilter();
        filter.AddPlayers(recipients);
        bot.EmitSound("buttons/blip1.wav", 75, 100, 1, CHAN_AUTO, 0, 1, filter);
        return;
    }
});
