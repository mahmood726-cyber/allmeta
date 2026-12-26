# Shi 2020 C1 SD for the default inputs and the tie case, in R 4.5.1: 1.8424952567488655 and 1.4231357492544587
# (the values pinned in tests/fixtures). n^0.6 = 10.456395525912731 in R and Node 24; Node 20/22 Math.pow gives ...733.
n<-50;a<-2.1;q1<-3.5;m<-4.8;q3<-6.1;b<-9.9
th<-1/(1+0.07*n^0.6)
s1<-th*(b-a)/(2*qnorm((n-0.375)/(n+0.25)))+(1-th)*(q3-q1)/(2*qnorm((0.75*n-0.125)/(n+0.25)))
cat(sprintf("%.17g %.17g %.17g\n",s1,th,n^0.6))
q1<-4.8
s2<-th*(b-a)/(2*qnorm((n-0.375)/(n+0.25)))+(1-th)*(q3-q1)/(2*qnorm((0.75*n-0.125)/(n+0.25)))
cat(sprintf("%.17g\n",s2))
