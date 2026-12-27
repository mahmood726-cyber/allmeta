library(RBesT)
m<-mixnorm(c(1,0,4e-5),sigma=1); f<-tempfile(); write_mix_json(m,f,digits=4); read_mix_json(f)
